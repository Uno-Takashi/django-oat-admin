# Research: Oat theme for the Django admin

Facts were read from the released packages on 2026-12-26: Django 5.2.9 and 6.1.4,
@knadh/oat 1.1.1.

## R1. Clean Architecture for an admin theme

**Decision**: yes, in a light form. Three layers with an enforced direction, and a Django edge that stays idiomatic.

**Rationale**: an admin theme is mostly templates and CSS, and `ModelAdmin` *is* the framework: hiding it behind
interfaces would add code without a second implementation ever existing. But the parts that go wrong in themes are pure
rules: which navigation item is current, what a user may see, how a colour scale becomes tokens, how actions are
grouped. Those have no reason to know Django, and are quick to test in isolation.

**Alternatives considered**: full ports and adapters around the ORM, forms and templates (rejected: a large surface that
only mirrors Django); no layers (rejected: settings, permissions, URL matching and search would end up in the admin
site, and each rule would need a request to be tested).

## R2. Which versions

**Decision**: Django 5.2, 6.0, 6.1; Python 3.10 to 3.15 and PyPy 3.11; tests on Linux. No upper limits.

**Rationale**: every Python that these releases support themselves: 5.2 from 3.10, the others from 3.12. 5.2 is the only
older release with security support. An upper limit in a library keeps projects from updating, and the resolver would
choose an old version of the package instead of reporting the conflict.

## R3. What changed in the admin between 5.2 and 6.1

| Change | Consequence |
|---|---|
| `{% csp_nonce_attr %}` is built in, `Media.render(attrs=...)` exists | Our own `{% nonce %}` and `{% media_with_nonce %}` tags, the same on every version |
| `InclusionAdminNode` takes a new first argument | We do not subclass it |
| Actions on the change form (`{% change_form_admin_actions %}`) | Rendered when the view supplies `action_form` |
| `admin_filters` (`to_object_display_value`, `truncated_unordered_list`) | Equivalents in our tag library |
| Breadcrumbs became `<ol>`, `coltype` and the title area moved | Our templates own the layout; both breadcrumb forms are styled |
| Pagination and calendars use new markup (`dialog`, `button`) | The CSS targets both forms |

## R4. Styling widgets of admin classes that do not use the theme

**Decision**: leave the widgets alone. Only the template of radio buttons and checkboxes is replaced, while the template
of the form renders.

**Rationale**: Oat styles the elements themselves, so Django's own fields already fit, in any admin class and on pages of
other apps. Django puts each choice into a `div` of its own with its label beside it; ours are rows of labels.

## R5. Column display

**Decision**: the `display` decorator returns finished, escaped HTML instead of setting attributes a custom list renderer
reads.

**Rationale**: Django's own `result_list` and read-only fields then work unchanged on every version.

## R6. Delivering CSS

**Decision**: one minified file out of Oat's published stylesheet and our own plain CSS, which is in a cascade layer
(`admin`) between Oat's components and its utilities. A theme from settings is served as a small versioned stylesheet by the admin site.

**Rationale**: no Node.js for users; no inline `<style>`, so a strict policy works. With the layer, our rules win over Oat's
whatever their specificity, and the stylesheet of a project wins over both without `!important`. Our files use only
variables, so `TOKENS` changes everything.

**Alternatives considered**: inline style with a nonce (rejected: breaks page caching and needs `style-src` nonces on
Django 5.2, which has no built-in support).

## R7. JavaScript

**Decision**: Oat's script plus one own file; no Alpine.js, no HTMX. Menus are `ot-dropdown` with the Popover API, dialogs
are `<dialog>` opened by `commandfor`, tabs are `ot-tabs`.

**Rationale**: the browser does the work: focus, Escape and the top layer, so a menu in a scrolling table is not cut off.
Alpine's standard build evaluates strings, which needs `unsafe-eval`. Conditional fields have
expressions in the same style, read by a small parser that never evaluates code.

## R8. Icons

**Decision**: Lucide, inlined as SVG from a packaged data file, with aliases for common Material Symbols names.

**Rationale**: Oat has no icons of its own. An icon font needs a separate
download and flashes text. The aliases let projects keep the icon names they already use.

## R9. The page scrolls, not the main area

**Decision**: keep Oat's sidebar layout, but let the page scroll and keep header and sidebar in place with `position: sticky`.

**Rationale**: Oat scrolls the `main` element. Then a long list prints only its first page, a phone never hides its address
bar, and the browser does not restore the position when going back.

## R10. Contrast

**Decision**: a few of Oat's colours for text are darker here (muted text, danger, success, warning). The colour of links
is lighter on dark pages.

**Rationale**: axe reports less than 4.5:1 for small text on grey and tinted backgrounds with the original values.
