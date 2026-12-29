import pytest
from django.apps import apps
from django.contrib import admin
from django.core import checks
from django.urls import path

from oat_admin.checks import check_installation, check_settings
from oat_admin.sites import OatAdminSite


def ids(messages):
    return [message.id for message in messages]


def test_the_default_site_is_replaced():
    assert isinstance(admin.site, OatAdminSite)
    assert apps.get_app_config("admin").default_site == "oat_admin.sites.OatAdminSite"


def test_a_site_chosen_by_the_project_stays():
    config = apps.get_app_config("oat_admin")
    admin_config = apps.get_app_config("admin")
    before = admin_config.default_site
    try:
        admin_config.default_site = "shop.admin.OwnSite"
        config.ready()
        assert admin_config.default_site == "shop.admin.OwnSite"
    finally:
        admin_config.default_site = before


@pytest.mark.django_db
def test_the_example_project_has_no_problems():
    assert checks.run_checks() == []


def test_the_order_of_the_apps_is_checked(settings):
    settings.INSTALLED_APPS = ["django.contrib.admin", "oat_admin", *settings.INSTALLED_APPS[2:]]
    assert ids(check_installation(None)) == ["oat_admin.E002"]


def test_a_missing_admin_is_reported(settings):
    settings.INSTALLED_APPS = ["oat_admin", "django.contrib.contenttypes"]
    assert ids(check_installation(None)) == ["oat_admin.E001"]


def test_settings_are_checked(configure):
    configure(
        SITE_TITEL="typo",
        STYLE="neon",
        THEME="blue",
        FORMS={},
        SIDEBAR={"navigation": [{"items": [{"title": "x", "icon": "no-such-icon"}, {"icon": "person"}]}]},
        ACCOUNT={"navigation": [{"title": "y", "icon": "neither-this"}]},
    )
    assert ids(check_settings(None)) == [
        "oat_admin.W001",
        "oat_admin.E003",
        "oat_admin.W002",
        "oat_admin.W002",
    ]


@pytest.mark.parametrize(
    ("option", "value"),
    [
        ("THEME_ACCENT", "indgo"),
        ("THEME_BASE", "no colour"),
        ("COLORS", {"primary": "indigo"}),
        ("COLORS", {"primary": {"600": "red; }"}}),
        ("TOKENS", {"dark": {"primary": "red; }"}}),
        ("TOKENS", {"dark": "red"}),
        ("BORDER_RADIUS", "8"),
    ],
)
def test_a_look_that_no_page_could_show_is_reported(configure, option, value):
    configure(**{option: value})
    assert ids(check_settings(None)) == ["oat_admin.E004"]


@pytest.mark.parametrize(
    "config",
    [
        {"THEME_ACCENT": "indigo", "COLORS": {"base": {"500": "#777"}}, "BORDER_RADIUS": "0.5rem"},
        {"THEME_ACCENT": lambda request: request.user.colour, "TOKENS": {"dark": lambda request: {}}},
        {"COLORS": "example.callbacks.theme"},
    ],
)
def test_a_look_that_is_fine_or_known_only_during_a_request(configure, config):
    configure(**config)
    assert check_settings(None) == []


def test_keys_inside_a_part_are_checked(configure):
    configure(
        SIDEBAR={"show_serach": True, "navigation": []},
        COMMAND={"search_models": True, "history": 1},
        LANGUAGE_FLAGS={"ja": "J"},
        COLORS={"primry": {"600": "#4338ca"}},
        TOKENS={"lihgt": {"primary": "red"}},
    )
    assert [message.msg for message in check_settings(None)] == [
        "OAT_ADMIN['COLORS'] has an unknown key 'primry'.",
        "OAT_ADMIN['TOKENS'] has an unknown key 'lihgt'.",
        "OAT_ADMIN['COMMAND'] has an unknown key 'history'.",
        "OAT_ADMIN['SIDEBAR'] has an unknown key 'show_serach'.",
    ]


def test_the_setting_of_an_own_site_is_checked(settings):
    class BackOffice(OatAdminSite):
        settings_name = "BACK_OFFICE"

    settings.BACK_OFFICE = {"SITE_SYMBL": "home", "THEME_ACCENT": "indgo"}
    site = BackOffice(name="back-office")
    messages = check_settings(None)
    assert ids(messages) == ["oat_admin.W001", "oat_admin.E004"]
    assert all(message.msg.startswith("BACK_OFFICE") for message in messages), site


def test_a_site_from_the_addresses_is_known(settings, monkeypatch):
    class BackOffice(OatAdminSite):
        settings_name = "BACK_OFFICE"

    made = []

    class Addresses:
        @property
        def urlpatterns(self):
            made.append(BackOffice(name="late"))
            return [path("late/", made[0].urls)]

    settings.BACK_OFFICE = {"THEME_ACCENT": "indgo"}
    settings.ROOT_URLCONF = Addresses()
    assert ids(check_settings(None)) == ["oat_admin.E004"]


def test_the_first_mistake_in_the_addresses_is_the_one_that_is_told(settings):
    settings.ROOT_URLCONF = "example.missing"
    with pytest.raises(ModuleNotFoundError, match=r"example\.missing"):
        check_settings(None)
    settings.ROOT_URLCONF = None
    assert check_settings(None) == []


def test_no_settings_are_fine():
    assert check_settings(None) == []


@pytest.mark.parametrize(
    ("theme", "expected"),
    [
        (None, []),
        ("dark", []),
        (lambda request: "dark", []),
        ("example.callbacks.theme", []),
        ("example.callbacks.missing", ["oat_admin.E003"]),
        (["dark"], ["oat_admin.E003"]),
    ],
)
def test_theme_may_be_a_function(configure, theme, expected):
    configure(THEME=theme)
    assert ids(check_settings(None)) == expected
