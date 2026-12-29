import re

import pytest
from django import VERSION
from playwright.sync_api import expect

# A browser that stores nothing, as in some private windows
REFUSE = "() => { Storage.prototype.setItem = () => { throw new DOMException('', 'QuotaExceededError'); }; }"


def test_sign_in(watched, live_server, superuser):
    watched.goto(f"{live_server.url}/admin/")
    watched.get_by_label("Username").fill("boss")
    watched.get_by_label("Password").fill("secret")
    watched.get_by_role("button", name="Log in").click()
    expect(watched.get_by_role("heading", name="Site administration")).to_be_visible()


def test_colour_scheme_is_remembered(goto):
    page = goto()
    root = page.locator("html")
    page.emulate_media(color_scheme="light")
    page.get_by_role("button", name="Colour scheme").click()
    page.get_by_role("menuitem", name="Dark").click()
    expect(root).to_have_class(re.compile(r"\bdark\b"))
    page.reload()
    expect(root).to_have_class(re.compile(r"\bdark\b"))


def test_colour_scheme_can_be_chosen_when_nothing_is_stored(goto):
    page = goto()
    root = page.locator("html")
    page.emulate_media(color_scheme="light")
    page.evaluate(REFUSE)
    page.get_by_role("button", name="Colour scheme").click()
    page.get_by_role("menuitem", name="Dark").click()
    expect(root).to_have_class(re.compile(r"\bdark\b"))
    page.get_by_role("button", name="Colour scheme").click()
    page.get_by_role("menuitem", name="Light").click()
    expect(root).not_to_have_class(re.compile(r"\bdark\b"))


def test_sidebar_is_remembered(goto):
    page = goto()
    sidebar = page.locator("#nav-sidebar")
    toggle = page.get_by_role("button", name="Toggle navigation")
    expect(sidebar).to_be_visible()
    expect(toggle).to_have_attribute("aria-expanded", "true")
    toggle.click()
    expect(sidebar).to_be_hidden()
    page.reload()
    expect(sidebar).to_be_hidden()
    expect(toggle).to_have_attribute("aria-expanded", "false")
    toggle.click()
    expect(sidebar).to_be_visible()


@pytest.mark.parametrize("width", [390, 1280])
@pytest.mark.parametrize("path", ["", "book/", "book/?o=5", "book/{pk}/change/", "book/{pk}/delete/"])
def test_pages_fit_the_window(goto, library, path, width):
    page = goto()
    page.set_viewport_size({"width": width, "height": 800})
    goto(f"library/{path}".format(pk=library.pk))
    assert page.evaluate("document.documentElement.scrollWidth") <= width


def test_sidebar_is_a_drawer_on_phones(goto):
    page = goto()
    page.set_viewport_size({"width": 390, "height": 800})
    page.reload()
    link = page.locator("#sidebar").get_by_role("link", name="Books")
    expect(link).not_to_be_in_viewport()
    page.get_by_role("button", name="Toggle navigation").click()
    link.click()
    expect(page).to_have_url(re.compile("/library/book/$"))


def test_the_menu_appears_at_once_with_less_motion(goto):
    page = goto()
    page.emulate_media(reduced_motion="reduce")
    page.set_viewport_size({"width": 390, "height": 800})
    page.reload()
    link = page.locator("#sidebar").get_by_role("link", name="Books", include_hidden=True)
    expect(link).to_be_hidden()
    opened = """link => {
        document.querySelector("[data-sidebar-toggle]").click();
        return getComputedStyle(link).visibility;
    }"""
    assert link.evaluate(opened) == "visible"


def test_filter_of_the_sidebar(goto, configure):
    configure(SIDEBAR={"show_search": True, "show_all_applications": True})
    page = goto()
    groups = page.locator("#sidebar [role=group]")
    page.locator("#nav-filter").fill("genr")
    expect(groups.get_by_role("link", name="Genres")).to_be_visible()
    expect(groups.get_by_role("link", name="Books")).to_be_hidden()
    expect(groups.get_by_role("link", name="Users")).to_be_hidden()
    page.locator("#nav-filter").fill("")
    expect(groups.get_by_role("link", name="Users")).to_be_visible()


def test_the_tests_notice_violations_of_the_policy(goto):
    if VERSION < (6, 0):
        pytest.skip("Django has no policy")
    page = goto()
    with page.expect_console_message(lambda message: re.search("Content.Security.Policy", message.text)):
        page.evaluate("document.head.append(Object.assign(document.createElement('script'), {text: '1'}))")
    page.problems.clear()


def test_user_menu(goto):
    page = goto()
    page.get_by_role("button", name="Account").click()
    page.get_by_role("menuitem", name="Log out").click()
    expect(page.get_by_text("Thanks for spending some quality time")).to_be_visible()


def test_a_menu_is_never_seen_at_another_place(goto):
    page = goto()
    # The browser may show the menu before this event, which gives it its place. The window hears it first.
    page.evaluate("""() => {
        const menu = document.querySelector('#user-menu');
        addEventListener('toggle', () => (window.opacityBefore = getComputedStyle(menu).opacity), true);
    }""")
    page.get_by_role("button", name="Account").click()
    menu = page.locator("#user-menu")
    expect(menu).to_have_css("opacity", "1")
    assert page.evaluate("opacityBefore") == "0"
    assert menu.bounding_box()["x"] > 900


def test_an_open_menu_follows_its_button(goto):
    page = goto()
    page.set_viewport_size({"width": 1280, "height": 400})
    page.locator("#content").evaluate("""content => {
        const place = document.createElement('ot-dropdown');
        place.innerHTML = `<button type="button" popovertarget="own">Own menu</button>
            <div popover id="own"><div role="menu"><a role="menuitem" href="#x">Item</a></div></div>`;
        content.prepend(place);
        content.style.paddingBlockEnd = '100rem';
    }""")
    button, menu = page.get_by_role("button", name="Own menu"), page.locator("#own")
    button.click()
    expect(menu).to_have_css("opacity", "1")
    distance = menu.bounding_box()["y"] - button.bounding_box()["y"]
    page.mouse.move(700, 300)
    page.mouse.wheel(0, 60)
    page.wait_for_function(
        """distance => {
            const top = (element) => element.getBoundingClientRect().top;
            return scrollY > 30 && Math.abs(top(own) - top(own.previousElementSibling) - distance) < 1;
        }""",
        arg=distance,
    )
    # What Safari does when an item is pressed
    page.locator("main").focus()
    menu.get_by_role("menu").click(position={"x": 2, "y": 2})
    expect(menu).to_be_visible()
    page.locator("#nav-sidebar a").first.focus()
    expect(menu).to_be_hidden()
