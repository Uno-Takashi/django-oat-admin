"""What frontend/build.mjs puts into the package."""

import json
import re
from importlib.resources import files

import pytest

PACKAGE = files("oat_admin")
STATIC = PACKAGE / "static/oat_admin"


def test_stylesheet_has_oat_and_the_theme():
    css = (STATIC / "css/oat-admin.css").read_text(encoding="utf-8")
    assert "ot-dropdown" in css
    assert "#changelist-form" in css
    # A project's own stylesheet is in no layer, so it wins without `!important`.
    layers = re.search(r"@layer ([a-z, ]+);", css)[1].replace(" ", "").split(",")
    assert layers == ["theme", "base", "components", "admin", "animations", "utilities"]


def test_stylesheet_only_refers_to_files_of_the_package():
    css = (STATIC / "css/oat-admin.css").read_text(encoding="utf-8")
    images = {match for match in re.findall(r"url\(([^)]*)\)", css) if "data:" not in match}
    assert images
    for image in images:
        assert (STATIC / "css" / image.strip("\"'")).is_file(), image


def test_icons_are_markup_without_the_svg_element():
    icons = json.loads((PACKAGE / "data/lucide.json").read_text(encoding="utf-8"))
    assert icons["check"] == '<path d="M20 6 9 17l-5-5" />'
    assert not [name for name, body in icons.items() if "<svg" in body or "<script" in body]


@pytest.mark.parametrize("name", ["oat", "chart.umd"])
def test_scripts_do_not_refer_to_a_missing_source_map(name):
    assert "sourceMappingURL" not in (STATIC / "js" / f"{name}.min.js").read_text(encoding="utf-8")
