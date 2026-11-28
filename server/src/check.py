import re
import shlex
from dataclasses import dataclass
from typing import Literal
from urllib.parse import urlsplit

import yaml


class CheckInputError(ValueError):
    pass


@dataclass(frozen=True)
class ImageReference:
    original: str
    registry: str | None = None
    repository: str | None = None
    tag: str | None = None
    reason: str | None = None


_VARIABLE = re.compile(r"\$(?:\{([A-Za-z_][A-Za-z0-9_]*)(?:(:-|-)([^{}]*))?\}|([A-Za-z_][A-Za-z0-9_]*))")
_REPOSITORY_PART = re.compile(r"[a-z0-9]+(?:(?:[._]|__|[-]+)[a-z0-9]+)*")
_TAG = re.compile(r"[\w][\w.-]{0,127}", re.ASCII)


def expand_variables(value: str, variables: dict[str, str]) -> str:
    def replace(match: re.Match[str]) -> str:
        name = match.group(1) or match.group(4)
        operator = match.group(2)
        default = match.group(3)
        if name in variables and (operator != ":-" or variables[name]):
            return variables[name]
        if operator and default is not None:
            return default
        return match.group(0)

    return _VARIABLE.sub(replace, value)


def parse_reference(original: str, resolved: str) -> ImageReference:
    if "$" in resolved:
        return ImageReference(original, reason="Image reference contains an unresolved variable")
    if "@" in resolved:
        return ImageReference(original, reason="Digest-pinned images cannot be checked by tag")

    registry = None
    parts = resolved.split("/")
    if len(parts) > 1 and ("." in parts[0] or ":" in parts[0] or parts[0] == "localhost"):
        registry = parts.pop(0)
    if not parts:
        return ImageReference(original, reason="Invalid image reference")

    name, separator, tag = parts[-1].partition(":")
    parts[-1] = name
    tag = tag if separator else "latest"
    if not _TAG.fullmatch(tag) or not all(_REPOSITORY_PART.fullmatch(part) for part in parts):
        return ImageReference(original, reason="Invalid image reference")
    if len(parts) == 1:
        parts.insert(0, "library")
    return ImageReference(original, registry, "/".join(parts), tag)


def extract_compose(data: object) -> list[ImageReference]:
    if not isinstance(data, dict) or not isinstance(data.get("services"), dict):
        raise CheckInputError("Expected a Compose file with a services mapping")
    references = []
    for service, config in data["services"].items():
        if not isinstance(config, dict):
            raise CheckInputError(f"Compose service {service!r} must be a mapping")
        if "image" not in config:
            continue
        image = config["image"]
        if not isinstance(image, str) or not image:
            raise CheckInputError(f"Compose service {service!r} has an invalid image")
        references.append(parse_reference(image, expand_variables(image, {})))
    return references


def dockerfile_lines(content: str):
    escape = "\\"
    for line in content.splitlines():
        directive = re.fullmatch(r"\s*#\s*escape\s*=\s*([\\`])\s*", line, re.IGNORECASE)
        if directive:
            escape = directive.group(1)
            break
        if line.strip() and not line.lstrip().startswith("#"):
            break

    current = ""
    for line in content.splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            continue
        if stripped.endswith(escape):
            current += stripped[:-1] + " "
        else:
            yield current + stripped
            current = ""
    if current:
        raise CheckInputError("Dockerfile ends with an unfinished line continuation")


def extract_dockerfile(content: str) -> list[ImageReference]:
    references = []
    variables: dict[str, str] = {}
    stages: set[str] = set()
    stage_count = 0
    found_from = False
    heredocs: list[str] = []
    for line in dockerfile_lines(content):
        if heredocs:
            if line.strip() == heredocs[0]:
                heredocs.pop(0)
            continue
        parts = line.split(maxsplit=1)
        instruction = parts[0].upper()
        argument = parts[1] if len(parts) > 1 else ""
        if instruction in {"RUN", "COPY", "ADD"}:
            heredocs = re.findall(r"<<-?['\"]?([A-Za-z_][A-Za-z0-9_]*)['\"]?", argument)
        if instruction == "RUN":
            flags = argument.split()
            for flag in flags:
                if not flag.startswith("--"):
                    break
                if flag.startswith("--mount="):
                    for option in flag.removeprefix("--mount=").split(","):
                        if option.startswith("from="):
                            image = option.removeprefix("from=")
                            if image.lower() not in stages:
                                references.append(parse_reference(image, image))
        if instruction == "ARG" and not found_from:
            name, separator, value = argument.strip().partition("=")
            if separator:
                variables[name] = expand_variables(value, variables)
        elif instruction in {"FROM", "COPY"}:
            try:
                words = shlex.split(argument)
            except ValueError as exc:
                raise CheckInputError(f"Invalid {instruction} instruction: {exc}") from exc
            if instruction == "FROM":
                found_from = True
                while words and words[0].startswith("--"):
                    words.pop(0)
                if not words or (len(words) != 1 and
                                 (len(words) != 3 or words[1].upper() != "AS")):
                    raise CheckInputError("Invalid FROM instruction")
                image = words[0]
                resolved = expand_variables(image, variables)
                if resolved.lower() != "scratch" and resolved.lower() not in stages:
                    references.append(parse_reference(image, resolved))
                if len(words) == 3:
                    stages.add(words[2].lower())
                stages.add(str(stage_count))
                stage_count += 1
            else:
                for word in words:
                    if not word.startswith("--"):
                        break
                    if word.startswith("--from="):
                        image = word.removeprefix("--from=")
                        if image.lower() not in stages:
                            references.append(parse_reference(image, image))
    if not found_from:
        raise CheckInputError("Expected a Dockerfile with a FROM instruction or a Compose file")
    return references


def extract_images(content: str) -> tuple[Literal["dockerfile", "yaml"], list[ImageReference]]:
    try:
        data = yaml.safe_load(content)
    except yaml.YAMLError:
        data = None
    if isinstance(data, dict) and "services" in data:
        return "yaml", extract_compose(data)
    return "dockerfile", extract_dockerfile(content)


def registry_host(url: str) -> str:
    parsed = urlsplit(url if "://" in url else f"//{url}")
    return parsed.netloc.lower()
