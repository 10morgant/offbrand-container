import asyncio
import os
from pathlib import Path

from fastapi import APIRouter, FastAPI, Depends, HTTPException, Query
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from shared.models import Image, ImageDBOtoRead, ImagePage, ImageRead, ImageTags, LastUpdated, Namespace, NamespacePage, NamespaceRead, Stats
from typing import Literal, Optional
from sqlmodel import SQLModel, col, select, func
from sqlmodel.ext.asyncio.session import AsyncSession

from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy.orm import selectinload

# from collector.src.collector.collect import collect

from shared.utils import read_registries
from check import CheckInputError, extract_images, registry_host


DEFAULT_DB_URL = "postgresql+psycopg2://appuser:StrongPassword123@localhost:5432/docker"
db: str = os.environ.get("DB_URL", DEFAULT_DB_URL)


def get_async_db_url() -> str:
    if db.startswith("postgresql+psycopg2://"):
        return db.replace("postgresql+psycopg2://", "postgresql+asyncpg://", 1)
    return db


app = FastAPI(
    # lifespan=lifespan,
    root_path="/"
)

router = APIRouter(prefix="/api")
app.include_router(router)
REGISTRIES = []


async def get_session():
    engine = create_async_engine(get_async_db_url(), echo=False)
    async with engine.begin() as conn:
        await conn.run_sync(SQLModel.metadata.create_all)
    async with AsyncSession(engine) as session:
        yield session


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
    ns_result = await session.exec(
        select(func.count()).select_from(Namespace).where(
            Namespace.src_registry == url)
    )
    ns = ns_result.one()

    ims_result = await session.exec(
        select(func.count()).select_from(
            Image).where(Image.src_registry == url)
    )
    ims = ims_result.one()

    tgs_result = await session.exec(
        select(func.count()).select_from(ImageTags).where(
            ImageTags.src_registry == url)
    )
    tgs = tgs_result.one()

    return Stats(namespaces=ns, images=ims, tags=tgs)


@router.get("/namespaces", response_model=NamespacePage, tags=["namespaces"])
async def list_namespaces(
    url: str = Query(),
    limit: int = Query(50, ge=0, le=500),
    offset: int = Query(0, ge=0),
    session: AsyncSession = Depends(get_session),
):
    print("namespace: ", url, limit, offset)
    total_result = await session.exec(
        select(func.count()).select_from(Namespace).where(
            Namespace.src_registry == url)
    )
    total = total_result.one()

    stmt = (
        select(Namespace)
        .options(selectinload(Namespace.images))
        .where(Namespace.src_registry == url)
    )
    if limit > 0:
        stmt = stmt.offset(offset).limit(limit)

    result = await session.exec(stmt)
    items = [
        NamespaceRead(
            id=ns.id,
            name=ns.name,
            num_images=len(ns.images),
            regsitry=ns.src_registry
        )
        for ns in result.all()
    ]

    return NamespacePage(total=total, limit=limit, offset=offset, items=items)


@router.get("/namespaces/{namespace:str}", response_model=NamespaceRead, tags=["namespaces"])
async def get_namespace(
    namespace: str,
    url: str = Query(),
    session: AsyncSession = Depends(get_session),
):
    print(namespace, url)
    stmt = (
        select(Namespace)
        .options(selectinload(Namespace.images))
        .where(Namespace.src_registry == url)
        .where(Namespace.name == namespace)
    )

    result = await session.exec(stmt)
    dbo = result.first()
    if dbo:
        image_ids = [image.id for image in dbo.images]
        tag_counts = {}
        if image_ids:
            tag_counts_result = await session.exec(
                select(ImageTags.image_id, func.count(ImageTags.id))
                .where(ImageTags.image_id.in_(image_ids))
                .group_by(ImageTags.image_id)
            )
            tag_counts = dict(tag_counts_result.all())

        return NamespaceRead(
            id=dbo.id,
            name=dbo.name,
            num_images=len(dbo.images),
            regsitry=dbo.src_registry,
            images=[
                ImageDBOtoRead(im, tags_len=tag_counts.get(im.id, 0))
                for im in dbo.images
            ]
        )
    raise HTTPException(404, f"{namespace} not found")


@router.get("/images", response_model=ImagePage)
async def list_images(
    url: str = Query(),
    limit: int = Query(50, ge=0, le=500),
    offset: int = Query(0, ge=0),
    namespace_id: Optional[int] = None,
    session: AsyncSession = Depends(get_session),
):
    print("images: ", url, limit, offset, namespace_id)
    count_stmt = select(func.count()) \
        .select_from(Image).where(Image.src_registry == url)

    items_stmt = select(Image).where(Image.src_registry == url)
    if limit > 0:
        items_stmt = items_stmt.offset(offset).limit(limit)

    if namespace_id is not None:
        count_stmt = count_stmt.where(Image.namespace_id == namespace_id)
        items_stmt = items_stmt.where(Image.namespace_id == namespace_id)

    count_result = await session.exec(count_stmt)
    total = count_result.one()

    result = await session.exec(items_stmt)
    images = result.all()
    image_ids = [image.id for image in images]
    tag_counts = {}
    if image_ids:
        tag_counts_result = await session.exec(
            select(ImageTags.image_id, func.count(ImageTags.id))
            .where(ImageTags.image_id.in_(image_ids))
            .group_by(ImageTags.image_id)
        )
        tag_counts = dict(tag_counts_result.all())

    items = [
        ImageDBOtoRead(image, tags_len=tag_counts.get(image.id, 0))
        for image in images
    ]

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

    registry_urls = {url}
    if any(reference.registry for reference in references):
        result = await session.exec(select(Image.src_registry).distinct())
        registry_urls.update(result.all())

    selected_registries = []
    reasons = []
    for reference in references:
        reason = reference.reason
        registry: str | None = url
        if reference.registry:
            matches = {
                candidate for candidate in registry_urls
                if registry_host(candidate) == reference.registry.lower()
            }
            if len(matches) > 1:
                reason = "Multiple cached registries match the image registry"
                registry = None
            elif matches:
                registry = matches.pop()
            else:
                registry = reference.registry
                reason = f"No registry matches \"{reference.registry}\""
        selected_registries.append(registry)
        reasons.append(reason)

    repositories = list({ref.repository for ref in references if ref.repository is not None})
    cached_images: dict[tuple[str, str], set[int]] = {}
    for start in range(0, len(repositories), 400):
        batch = repositories[start:start + 400]
        result = await session.exec(
            select(Image)
            .where(col(Image.src_registry).in_(registry_urls))
            .where(col(Image.qualified_name).in_(batch))
        )
        for image in result.all():
            if image.id is not None:
                cached_images.setdefault((image.src_registry, image.qualified_name), set()).add(image.id)

    image_ids = {image_id for ids in cached_images.values() for image_id in ids}
    wanted_tags = list({ref.tag for ref in references if ref.tag is not None})
    cached_tags = set()
    image_ids_list = list(image_ids)
    for start in range(0, len(image_ids_list), 400):
        for tag_start in range(0, len(wanted_tags), 400):
            result = await session.exec(
                select(ImageTags.image_id, ImageTags.name)
                .where(col(ImageTags.image_id).in_(image_ids_list[start:start + 400]))
                .where(col(ImageTags.name).in_(wanted_tags[tag_start:tag_start + 400]))
            )
            cached_tags.update(result.all())

    items = []
    for reference, registry, reason in zip(references, selected_registries, reasons):
        image_ids_for_reference = (
            cached_images.get((registry, reference.repository), set())
            if registry is not None and reference.repository is not None else set()
        )
        status: Literal["satisfied", "missing", "unavailable", "uncheckable"]
        if reason:
            status = "uncheckable"
        elif not image_ids_for_reference:
            status = "unavailable"
            reason = f"No images for the: {reference.repository}"   
        elif not any((image_id, reference.tag) in cached_tags for image_id in image_ids_for_reference):
            status = "missing"
            reason = f"Tag \"{reference.tag}\" not found: {reference.repository}"
        else:
            status = "satisfied"
        items.append(CheckResult(
            image=reference.original,
            registry=registry,
            repository=reference.repository,
            tag=reference.tag,
            status=status,
            reason=reason,
        ))
    return CheckResponse(type=file_type, images=items)


@router.get("/namespaces/{namespace:str}/images/{image:str}", response_model=ImageRead)
async def fetch_image(
    namespace: str,
    image: str,
    url: str = Query(),
    limit: int = Query(50, ge=0, le=500),
    offset: int = Query(0, ge=0),
    namespace_id: Optional[int] = None,
    session: AsyncSession = Depends(get_session),
):
    print("images: ", image, url, limit, offset, namespace_id)

    stmt = (
        select(Image)
        .options(selectinload(Image.tags))
        .where(Image.src_registry == url)
        .where(Image.namespace_name == namespace)
        .where(Image.name == image)
    )

    result = await session.exec(stmt)
    dbo = result.first()
    if dbo:
        return ImageDBOtoRead(dbo, True)
    raise HTTPException(404, f"{namespace}/{image} not found")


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


# @app.get("/{full_path:path}")
# async def spa_fallback(full_path: str, request: Request):
#     # If it's a real file in dist (favicon.ico, manifest.json, etc), serve it
#     DIST_DIR = Path("static")
#     candidate = DIST_DIR / full_path
#     if full_path and candidate.is_file():
#         return FileResponse(candidate)
#     # Otherwise hand control to the client-side router
#     return FileResponse(DIST_DIR / "index.html")
@app.get("/{path:path}")
async def spa(path: str):
    STATIC = Path("static")
    file = STATIC / path

    if path and file.exists() and file.is_file():
        return FileResponse(file)

    return FileResponse(STATIC / "index.html")
