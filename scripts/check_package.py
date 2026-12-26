"""Checks the installed package in a new, empty project that follows the README.

    python scripts/check_package.py EMPTY_FOLDER

`uv run nox -s package` builds the wheel, installs it with nothing but Django and runs this.
"""

import os
import re
import subprocess
import sys
from importlib.metadata import metadata
from pathlib import Path

PRODUCTION = """
INSTALLED_APPS = ["oat_admin", *INSTALLED_APPS]
DEBUG = False
ALLOWED_HOSTS = ["*"]
STATIC_ROOT = BASE_DIR / "collected"
STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.ManifestStaticFilesStorage"},
}
OAT_ADMIN = {"SITE_HEADER": "Bookshop", "THEME_ACCENT": "indigo"}
"""
CHART = """{% load oat_admin %}
{% component "oat_admin/components/chart/bar.html" with data=data %}{% endcomponent %}"""
PAGES = [
    "",
    "auth/user/",
    "auth/user/add/",
    "auth/group/",
    "auth/user/1/change/",
    "auth/user/1/password/",
    "auth/user/1/delete/",
]
FILES = ["css/oat-admin", "js/admin", "js/oat.min", "js/theme-init", "js/chart.umd.min"]


def manage(folder: Path, *arguments: str) -> None:
    subprocess.run([sys.executable, "-W", "error", "manage.py", *arguments], cwd=folder, check=True)  # noqa: S603


def check_static_files(html: str, folder: Path) -> set[str]:
    """Every address of a file has the hash of its content and exists."""
    from django.contrib.staticfiles.storage import staticfiles_storage

    found = set(re.findall(r'="([^"]*/static/[^"]*)"', html))
    for url in found:
        name = url.removeprefix("/static/")
        assert (folder / "collected" / name).is_file(), f"{url} does not exist"
        assert name in staticfiles_storage.hashed_files.values(), f"{url} has no hash"
    return found


def create_project(folder: Path) -> None:
    subprocess.run([sys.executable, "-m", "django", "startproject", "shop", folder], check=True)  # noqa: S603
    with (folder / "shop" / "settings.py").open("a", encoding="utf-8") as settings:
        settings.write(PRODUCTION)
    manage(folder, "check", "--fail-level", "WARNING")
    manage(folder, "migrate", "--verbosity", "0")
    manage(folder, "collectstatic", "--no-input", "--verbosity", "0")


def check_installation() -> None:
    import oat_admin

    assert "site-packages" in oat_admin.__file__, f"This is not the installed package: {oat_admin.__file__}"
    description = metadata("django-oat-admin").get_payload()
    assert "](https://" in description
    assert not re.search(r"\]\((?!http)", description), "The page on PyPI has a link into the repository"


def check_pages(folder: Path) -> set[str]:
    """The pages answer and look like the theme. Returns the addresses of their files."""
    from django.contrib.auth.models import User
    from django.test import Client

    visitor, user = Client(), Client()
    user.force_login(User.objects.create_superuser("admin"))
    files = set()
    for client, page in [(visitor, "login/"), *((user, page) for page in PAGES)]:
        response = client.get(f"/admin/{page}")
        assert response.status_code == 200, f"/admin/{page}: {response.status_code}"
        assert "Bookshop" in response.text
        files |= check_static_files(response.text, folder)
    assert "<svg" in response.text
    theme = re.search(r'href="(/admin/oat/theme\.css[^"]*)"', response.text)[1]
    assert b"--primary:" in user.get(theme).content
    return files


def check_chart(folder: Path) -> set[str]:
    from django.template import engines

    data = {"labels": ["A"], "datasets": [{"data": [1]}]}
    return check_static_files(engines["django"].from_string(CHART).render({"data": data}), folder)


def main() -> None:
    folder = Path(sys.argv[1]).resolve()
    create_project(folder)
    sys.path.insert(0, str(folder))
    os.environ["DJANGO_SETTINGS_MODULE"] = "shop.settings"
    import django

    django.setup()
    check_installation()
    files = check_pages(folder) | check_chart(folder)
    for name in FILES:
        assert any(f"oat_admin/{name}." in url for url in files), f"No page uses {name}"
    print(f"Django {django.get_version()}: {len(PAGES) + 1} pages, {len(files)} static files.")


if __name__ == "__main__":
    main()
