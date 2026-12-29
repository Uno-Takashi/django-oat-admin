# Components and own pages

## The first page

`DASHBOARD_CALLBACK` adds to the context of the first page, and a template of your project shows it:

```python
def dashboard(request, context):
    context["revenue"] = {
        "labels": ["May", "June", "July"],
        "datasets": [{"label": "Revenue", "data": [1200, 1900, 1700]}],
    }
    return context
```

```django
{# templates/admin/index.html #}
{% extends "admin/index.html" %}
{% load oat_admin %}

{% block dashboard %}
<div class="dashboard-section">
  {% component "oat_admin/components/card.html" with title="Revenue" %}
    {% component "oat_admin/components/chart/bar.html" with data=revenue label="Revenue by month" %}{% endcomponent %}
  {% endcomponent %}
</div>
{% endblock %}
```

The folder of this template has to be found before the one of the theme: use `DIRS` in `TEMPLATES`, or an app that stands
before `oat_admin`. The list of applications follows below it. To leave the list out, override the block `content`
instead.

## Using components

`{% component "template" with key=value %}content{% endcomponent %}` shows a template. The content is its `children`.
Components see only what they are given, besides the request and the user. `include_context` passes everything on.

`{% capture as name silent %}...{% endcapture %}` keeps a piece of HTML for later, for example for the foot of a card.

All templates are in `oat_admin/components/`:

| Component | Values |
|---|---|
| `button.html` | `href`, or `submit`, `name`, `value`, `form`; `variant`, `size`, `icon`, `title`, `attrs` |
| `card.html` | `title`, `description`, `title_icon`, `icon`, `label`, `action`, `footer`, `href`, `size`; `title_class`, `icon_class` |
| `chart/bar.html`, `chart/line.html` | `data`, `options`, `height`, `width`, `label`, `tooltip` |
| `container.html` | Centres its content, at most 1200 pixels wide |
| `flex.html` | Its content in a row, or with `col` in a column |
| `icon.html` | The name of the icon is the content |
| `link.html` | `href`, `icon`, `external` |
| `navigation.html` | `items` with `title`, `link`, `icon`, `active`; `label` |
| `progress.html` | `title`, `description`, `value`, `color`, `progress_class`; or `items` with `title`, `value`, `color` |
| `separator.html` | `vertical` |
| `table.html` | `table` with `headers`, `rows`, `empty`; `title`, `height` |
| `text.html`, `title.html` | Only their content |
| `tracker.html` | `data` with `color`, `tooltip`, `href`; `label`, `size` |

All of them take `class`, except the table. `size="small"` makes a button, a card or a tracker smaller. Colours are the names of labels: `success`, `info`, `warning`, `danger` and so on.

Icons in your own markup: `{% icon "truck" %}`.

### Charts

`data` and `options` are what [Chart.js](https://www.chartjs.org/docs/latest/) expects, as Python objects or as JSON.
Texts, grid and tooltips follow the theme, in light and in dark. Up to eight series have fixed colours of their own;
`borderColor` and `backgroundColor` in a dataset change them, for example to `"var(--primary)"`.

- `label` is the name of the chart for screen readers. Every chart also offers its numbers as a table.
- `suffixYAxis` in a dataset puts a unit behind the numbers of its axis. `displayXAxis` and `displayYAxis` hide an axis with `False`,
  and `maxTicksXLimit` limits the labels below.
- `options={"indexAxis": "y"}` lays the bars down.
- Axes of the type `time` do not work, because Chart.js needs another package for them. Use texts as labels.
- The script of Chart.js is loaded only on pages with a chart.

### Components with their own data

```python
from oat_admin.components import BaseComponent, register_component


@register_component
class OrderTotal(BaseComponent):
    def get_context_data(self, **kwargs):
        orders = Order.objects.filter(status=kwargs["status"])
        return {**kwargs, "children": orders.count()}
```

```django
{% component "oat_admin/components/title.html" with component_class="OrderTotal" status="paid" %}{% endcomponent %}
```

`self.request` is the request. The module has to be imported, for example by `admin.py`.

### Classes for the arrangement

Oat styles plain HTML and has only a few classes. These are the useful ones for own pages:

| | |
|---|---|
| Side by side | `columns-2`, `columns-3`, `columns-4`: equal columns, below each other on narrow screens. Oat's `row` with `col-1` to `col-12` for other shares |
| Flex | `flex`, `flex-col`, `hstack` (a row with gaps), `vstack` (a column with gaps), `items-center`, `justify-center`, `justify-between`, `justify-end` |
| Space | `gap-1`, `gap-2`, `gap-4`, `gap-6`; `mt-2`, `mt-4`, `mt-6`, `mb-2`, `mb-4`, `mb-6`; `w-100` |
| Text | `text-light` and `text-lighter` for quieter text |

For everything else, add a stylesheet with `STYLES`. It wins over the theme without `!important`, and can use the variables
of [Oat](https://oat.ink/customizing/), such as `var(--primary)` or `var(--space-4)`.

## Own pages

A class-based view with the frame of the admin:

```python
from django.views.generic import TemplateView

from oat_admin.views import ModelAdminViewMixin


class OrderReport(ModelAdminViewMixin, TemplateView):
    title = "Report"
    permission_required = "shop.view_order"
    template_name = "shop/report.html"
```

It belongs to a model, or to the whole site:

```python
class OrderAdmin(ModelAdmin):
    custom_urls = [("report/", "shop_order_report", OrderReport.as_view())]


OAT_ADMIN = {
    "SITE_VIEWS": [("report/", "report", "shop.views.OrderReport")],
}
```

Each entry has the address, its name (`admin:shop_order_report`) and the view. `SITE_VIEWS` takes the dotted path of the
class. The template extends `admin/base_site.html` and fills the block `content`.

`permission_required` has to be set. The view is only reachable for users of the admin.
