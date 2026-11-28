import asyncio
import os
from contextlib import asynccontextmanager
from dataclasses import dataclass
from itertools import batched
from pathlib import Path

from fastapi import APIRouter, FastAPI, Depends, HTTPException, Query
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from shared.models import Image, ImageDBOtoRead, ImagePage, ImageRead, ImageTags, LastUpdated, Namespace, NamespacePage, NamespaceRead, Stats
from typing import Literal, Optional, Sequence
from sqlmodel import SQLModel, col, select, func
from sqlmodel.ext.asyncio.session import AsyncSession

from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy.orm import selectinload

from shared.utils import read_registries
from check import CheckInputError, ImageReference, extract_images, registry_host


DEFAULT_DB_URL = "postgresql+psycopg2://appuser:StrongPassword123@localhost:5432/docker"
db: str = os.environ.get("DB_URL", DEFAULT_DB_URL)
STATIC_DIR = Path("static").resolve()
IN_BATCH_SIZE = 400


def get_async_db_url() -> str:
    if db.startswith("postgresql+psycopg2://"):
        return db.replace("postgresql+psycopg2://", "postgresql+asyncpg://", 1)
    return db


engine = create_async_engine(get_async_db_url(), echo=False)


@asynccontextmanager
async def lifespan(_: FastAPI):
    async with engine.begin() as conn:
        await conn.run_sync(SQLModel.metadata.create_all)
    yield
    await engine.dispose()


app = FastAPI(
    lifespan=lifespan,
    root_path="/"
)

router = APIRouter(prefix="/api")
app.include_router(router)
REGISTRIES = []


async def get_session():
    async with AsyncSession(engine) as session:
        yield session


async def count_rows(session: AsyncSession, model, url: str, *conditions) -> int:
    result = await session.exec(
        select(func.count()).select_from(model)
        .where(model.src_registry == url, *conditions)
    )
    return result.one()


def paginate(stmt, limit: int, offset: int):
    # limit=0 means "no limit"; offset still applies.
    stmt = stmt.offset(offset)
    return stmt.limit(limit) if limit > 0 else stmt


async def to_image_reads(session: AsyncSession, images: Sequence[Image]) -> list[ImageRead]:
    image_ids = [image.id for image in images if image.id is not None]
    tag_counts: dict[int, int] = {}
    if image_ids:
        result = await session.exec(
            select(ImageTags.image_id, func.count(ImageTags.id))
            .where(col(ImageTags.image_id).in_(image_ids))
            .group_by(ImageTags.image_id)
        )
        tag_counts = dict(result.all())
    return [ImageDBOtoRead(image, tags_len=tag_counts.get(image.id, 0)) for image in images]


@router.get("/registries")
def get_registries():
    global REGISTRIES
    if len(REGISTRIES) < 1:
        reg = read_registries()
        if reg:
            REGISTRIES = reg
    return REGISTRIES


@router.get("/last-updated")
async def get_last_updated(session: AsyncSession = Depends(get_session)) -> dict:
    row = await session.get(LastUpdated, 1)
    if row is None:
        return {"timestamp": None}
    return {"timestamp": row.timestamp.isoformat()}


@router.get("/stats")
async def stats(url: str = Query(), session: AsyncSession = Depends(get_session)) -> Stats:
    return Stats(
        namespaces=await count_rows(session, Namespace, url),
        images=await count_rows(session, Image, url),
        tags=await count_rows(session, ImageTags, url),
    )


@router.get("/namespaces", response_model=NamespacePage, tags=["namespaces"])
async def list_namespaces(
    url: str = Query(),
    limit: int = Query(50, ge=0, le=500),
    offset: int = Query(0, ge=0),
    session: AsyncSession = Depends(get_session),
):
    total = await count_rows(session, Namespace, url)

    # Outer join so namespaces without images are kept with a count of 0.
    stmt = paginate(
        select(Namespace, func.count(col(Image.id)))
        .outerjoin(Image, col(Image.namespace_id) == col(Namespace.id))
        .where(Namespace.src_registry == url)
        .group_by(col(Namespace.id))
        .order_by(col(Namespace.name), col(Namespace.id)),
        limit, offset,
    )

    result = await session.exec(stmt)
    items = [
        NamespaceRead(
            id=ns.id,
            name=ns.name,
            num_images=num_images,
            regsitry=ns.src_registry
        )
        for ns, num_images in result.all()
    ]

    return NamespacePage(total=total, limit=limit, offset=offset, items=items)


@router.get("/namespaces/{namespace:str}", response_model=NamespaceRead, tags=["namespaces"])
async def get_namespace(
    namespace: str,
    url: str = Query(),
    session: AsyncSession = Depends(get_session),
):
    stmt = (
        select(Namespace)
        .options(selectinload(Namespace.images))
        .where(Namespace.src_registry == url)
        .where(Namespace.name == namespace)
    )

    result = await session.exec(stmt)
    dbo = result.first()
    if not dbo:
        raise HTTPException(404, f"{namespace} not found")

    return NamespaceRead(
        id=dbo.id,
        name=dbo.name,
        num_images=len(dbo.images),
        regsitry=dbo.src_registry,
        images=await to_image_reads(session, dbo.images),
    )


@router.get("/images", response_model=ImagePage)
async def list_images(
    url: str = Query(),
    limit: int = Query(50, ge=0, le=500),
    offset: int = Query(0, ge=0),
    namespace_id: Optional[int] = None,
    session: AsyncSession = Depends(get_session),
):
    conditions = [Image.src_registry == url]
    if namespace_id is not None:
        conditions.append(Image.namespace_id == namespace_id)

    count_result = await session.exec(
        select(func.count()).select_from(Image).where(*conditions)
    )
    total = count_result.one()

    result = await session.exec(paginate(
        select(Image).where(*conditions).order_by(col(Image.name), col(Image.id)),
        limit, offset,
    ))
    items = await to_image_reads(session, result.all())

    return ImagePage(total=total, limit=limit, offset=offset, items=items)


class CheckRequest(BaseModel):
    content: str = Field(min_length=1)


class CheckResult(BaseModel):
    image: str
    registry: str | None
    repository: str | None
    tag: str | None
    status: Literal["satisfied", "missing", "unavailable", "uncheckable"]
    reason: str | None = None


class CheckResponse(BaseModel):
    type: Literal["dockerfile", "yaml"]
    images: list[CheckResult]


@dataclass(frozen=True)
class ResolvedReference:
    reference: ImageReference
    registry: str | None
    reason: str | None


async def known_registry_urls(
    session: AsyncSession, default_url: str, references: Sequence[ImageReference]
) -> set[str]:
    urls = {default_url}
    if any(reference.registry for reference in references):
        result = await session.exec(select(Image.src_registry).distinct())
        urls.update(result.all())
    return urls


def resolve_reference(
    reference: ImageReference, default_url: str, registry_urls: set[str]
) -> ResolvedReference:
    if not reference.registry:
        return ResolvedReference(reference, default_url, reference.reason)

    matches = {
        candidate for candidate in registry_urls
        if registry_host(candidate) == reference.registry.lower()
    }
    if len(matches) > 1:
        return ResolvedReference(
            reference, None, "Multiple cached registries match the image registry")
    if matches:
        return ResolvedReference(reference, matches.pop(), reference.reason)
    return ResolvedReference(
        reference, reference.registry, f"No registry matches \"{reference.registry}\"")


async def load_cached_images(
    session: AsyncSession, checkable: Sequence[ResolvedReference]
) -> dict[tuple[str, str], set[int]]:
    registries = {item.registry for item in checkable if item.registry is not None}
    repositories = list({
        item.reference.repository for item in checkable if item.reference.repository is not None
    })
    cached: dict[tuple[str, str], set[int]] = {}
    for batch in batched(repositories, IN_BATCH_SIZE):
        result = await session.exec(
            select(Image)
            .where(col(Image.src_registry).in_(registries))
            .where(col(Image.qualified_name).in_(batch))
        )
        for image in result.all():
            if image.id is not None:
                cached.setdefault((image.src_registry, image.qualified_name), set()).add(image.id)
    return cached


async def load_cached_tags(
    session: AsyncSession,
    checkable: Sequence[ResolvedReference],
    cached_images: dict[tuple[str, str], set[int]],
) -> set[tuple[int, str]]:
    image_ids = list({image_id for ids in cached_images.values() for image_id in ids})
    wanted_tags = list({item.reference.tag for item in checkable if item.reference.tag is not None})
    cached: set[tuple[int, str]] = set()
    for id_batch in batched(image_ids, IN_BATCH_SIZE):
        for tag_batch in batched(wanted_tags, IN_BATCH_SIZE):
            result = await session.exec(
                select(ImageTags.image_id, ImageTags.name)
                .where(col(ImageTags.image_id).in_(id_batch))
                .where(col(ImageTags.name).in_(tag_batch))
            )
            cached.update(result.all())
    return cached


def classify_reference(
    item: ResolvedReference,
    cached_images: dict[tuple[str, str], set[int]],
    cached_tags: set[tuple[int, str]],
) -> CheckResult:
    reference = item.reference
    reason = item.reason
    status: Literal["satisfied", "missing", "unavailable", "uncheckable"]

    image_ids = (
        cached_images.get((item.registry, reference.repository), set())
        if item.registry is not None and reference.repository is not None else set()
    )
    if reason:
        status = "uncheckable"
    elif not image_ids:
        status = "unavailable"
        reason = f"No images for the: {reference.repository}"
    elif not any((image_id, reference.tag) in cached_tags for image_id in image_ids):
        status = "missing"
        reason = f"Tag \"{reference.tag}\" not found: {reference.repository}"
    else:
        status = "satisfied"

    return CheckResult(
        image=reference.original,
        registry=item.registry,
        repository=reference.repository,
        tag=reference.tag,
        status=status,
        reason=reason,
    )


@router.post("/check", response_model=CheckResponse)
async def check(
    request: CheckRequest,
    url: str = Query(min_length=1),
    session: AsyncSession = Depends(get_session),
):
    try:
        file_type, references = extract_images(request.content)
    except CheckInputError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    registry_urls = await known_registry_urls(session, url, references)
    resolved = [resolve_reference(reference, url, registry_urls) for reference in references]
    checkable = [item for item in resolved if not item.reason]

    cached_images = await load_cached_images(session, checkable)
    cached_tags = await load_cached_tags(session, checkable, cached_images)

    return CheckResponse(
        type=file_type,
        images=[classify_reference(item, cached_images, cached_tags) for item in resolved],
    )


@router.get("/namespaces/{namespace:str}/images/{image:str}", response_model=ImageRead)
async def fetch_image(
    namespace: str,
    image: str,
    url: str = Query(),
    session: AsyncSession = Depends(get_session),
):
    stmt = (
        select(Image)
        .options(selectinload(Image.tags))
        .where(Image.src_registry == url)
        .where(Image.namespace_name == namespace)
        .where(Image.name == image)
    )

    result = await session.exec(stmt)
    dbo = result.first()
    if not dbo:
        raise HTTPException(404, f"{namespace}/{image} not found")
    return ImageDBOtoRead(dbo, True, tags_len=len(dbo.tags))


async def search_table(session: AsyncSession, model, url: str, q: str, limit: int = 25):
    stmt = select(model).where(model.src_registry == url).where(
        model.name.ilike(f"{q}%")).limit(limit)
    result = await session.exec(stmt)
    return result.all()


async def search_both(session: AsyncSession, url: str, q: str, limit: int = 25):
    stmt = select(Image).where(Image.src_registry == url).where(
        Image.qualified_name.ilike(f"{q}%")).limit(limit)
    result = await session.exec(stmt)
    return result.all()


@router.get("/search")
async def search(
    url: str = Query(),
    q: str = Query(..., min_length=1, max_length=100),
    session: AsyncSession = Depends(get_session)
):
    query = q.strip()
    query = query.removesuffix("/")
    query = query.split(":")[0] if ":" in query else query

    namespaces, images, both = await asyncio.gather(
        search_table(session, Namespace, url, query),
        search_table(session, Image, url, query),
        search_both(session, url, query)
    )
    return {
        "namespaces": [r.dict() for r in namespaces],
        "images": [r.dict() for r in images],
        "qualified": [r.dict() for r in both]
    }


# app.mount("/", StaticFiles(directory="static", html=True), name="static")


@app.get("/{path:path}")
async def spa(path: str):
    if path == "api" or path.startswith("api/"):
        raise HTTPException(404, "Not found")

    # Resolve first so "..", symlinks and absolute-looking paths can't escape STATIC_DIR.
    file = (STATIC_DIR / path).resolve()
    if path and file.is_relative_to(STATIC_DIR) and file.is_file():
        return FileResponse(file)

    return FileResponse(STATIC_DIR / "index.html")
