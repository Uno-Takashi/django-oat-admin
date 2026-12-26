"""Prepares the widgets of a form, whatever admin class it comes from.

Oat styles the elements themselves, so ordinary fields need no class.
"""

from django import forms
from django.contrib.admin.widgets import RelatedFieldWidgetWrapper

# Django puts every choice into a `div` of its own. Ours are rows of labels, which Oat knows how to style.
_CHOICE_TEMPLATES = {
    "django/forms/widgets/radio.html",
    "django/forms/widgets/checkbox_select.html",
}
_CHOICES = "admin/widgets/radio.html"


def name_widget(widget: forms.Widget, label: object) -> None:
    """A name for a field in a table, where only the head of the column says what it is."""
    if isinstance(widget, RelatedFieldWidgetWrapper):
        widget = widget.widget
    if not isinstance(widget, forms.RadioSelect | forms.CheckboxSelectMultiple):  # Their choices have names.
        widget.attrs.setdefault("aria-label", str(label))


def style_widget(widget: forms.Widget) -> None:
    """Safe to call on the widgets of a form instance: Django copies them for every form."""
    if isinstance(widget, RelatedFieldWidgetWrapper):
        style_widget(widget.widget)
    elif isinstance(widget, forms.MultiWidget):
        for part in widget.widgets:
            style_widget(part)
    elif getattr(widget, "template_name", None) in _CHOICE_TEMPLATES:
        widget.template_name = _CHOICES
