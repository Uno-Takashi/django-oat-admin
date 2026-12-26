"""Names of colours and buttons in options and settings, and how Oat writes them."""

from collections.abc import Mapping
from typing import NamedTuple

TONES = {
    "success": "success",
    "info": "info",
    "warning": "warning",
    "danger": "danger",
    "destructive": "danger",
    "error": "danger",
    "primary": "primary",
    "secondary": "secondary",
    "default": "secondary",
    "outline": "outline",
}
DEFAULT_TONE = "secondary"

# For buttons, where the default is a plain button with a border.
BUTTONS = {**TONES, "default": "outline", "ghost": "ghost", "link": "link"}
SIZES = {
    "sm": "small",
    "small": "small",
    "lg": "large",
    "large": "large",
    "icon": "icon",
    "icon-sm": "icon small",
    "icon-lg": "icon large",
}


class Look(NamedTuple):
    """Oat has classes for the shape of an element, and `data-variant` for its colour."""

    css_class: str = ""
    variant: str = ""


def tone(name: str | None) -> str:
    return TONES.get(str(name).lower(), DEFAULT_TONE) if name else DEFAULT_TONE


def button_variant(name: str | None) -> str:
    return BUTTONS.get(str(name).lower(), "primary")


def look(variant: str) -> Look:
    """How a button or a badge gets its variant. `primary` is Oat's own look of both."""
    if variant in ("outline", "ghost", "link"):
        return Look(css_class=variant)
    return Look(variant="" if variant == "primary" else variant)


def button_look(name: str | None, size: str | None = None) -> Look:
    shape, variant = look(button_variant(name))
    return Look(" ".join(part for part in (shape, SIZES.get(str(size), "")) if part), variant)


def label_tone(value: object, label: object) -> str:
    """The tone for `value`, given the `label` argument of the display decorator.

    A mapping gives a tone per value, a string gives one tone for all, and `True` means the default.
    """
    if isinstance(label, Mapping):
        return tone(label.get(value))
    if isinstance(label, str):
        return tone(label)
    return DEFAULT_TONE
