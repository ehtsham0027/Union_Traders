# UI/UX Specification

## 1. Approved visual reference

The user selected the image attached in the conversation (also included
as `references/selected-ui-reference.webp`). This is the definitive
design direction for the application.

**Style:** modern architectural corporate luxury\
**Mood:** polished, lively, professional and premium\
**Primary palette:** midnight navy / deep blue\
**Accent:** champagne gold / amber\
**Surfaces:** white and soft cool grey\
**Imagery:** modern commercial architecture and glass buildings\
**Typography:** modern, clean sans-serif; exact font to be selected
during implementation\
**Motion:** smooth, restrained transitions and micro-interactions

Do not reintroduce the earlier book/library theme. Do not substitute a
generic admin template for the selected reference.

## 2. Design tokens (starting proposal)

These are implementation starting points, not exact sampled values from
the screenshot.

  Token            Suggested value   Use
  ---------------- ----------------- -------------------------------
  `navy-950`       `#071B33`         Deep sidebar/background
  `navy-800`       `#0B2B4C`         Primary navigation and header
  `navy-700`       `#123D64`         Hover/active surfaces
  `gold-500`       `#D99B2B`         Primary CTA/accent
  `gold-400`       `#E7B65C`         Highlight/hover
  `surface`        `#FFFFFF`         Cards and modals
  `canvas`         `#F3F5F8`         Main workspace
  `border`         `#DCE2E9`         Subtle separators
  `text-primary`   `#152235`         Main text
  `text-muted`     `#6D7887`         Secondary text
  `success`        `#23965B`         Success status
  `warning`        `#D99020`         Warning status
  `danger`         `#D64545`         Destructive status
  `chart-blue`     `#426FE0`         Sales charts

Use colors consistently and preserve readable contrast. Do not use gold
for long text or low-contrast controls.

## 3. Global application shell

-   Dark navy left sidebar with logo/brand area.
-   Active navigation item highlighted with gold/amber.
-   Main content on a light neutral canvas.
-   Top bar with firm selector, notifications and user menu.
-   Architectural hero/banner imagery on selected pages, especially
    dashboard and login.
-   Cards with modest rounding and soft shadows.
-   Clear page title and short supporting description.
-   Responsive collapse behavior for narrower screens.

The sample brand in the reference is "UNION TRADERS Business Suite".
Treat it as provisional branding until the user confirms the actual
application name/logo.

## 4. Login page

-   Split layout: architectural image/brand panel and a clean login
    panel.
-   Welcome heading, email and password fields.
-   Password visibility toggle.
-   Remember-me option.
-   Forgot-password link.
-   Prominent navy/gold sign-in action.
-   Loading, validation and error states.
-   No prefilled real user credentials in production.

## 5. Dashboard

-   Personalized greeting.
-   Current firm selector and authorized All Firms option.
-   Quick actions: Upload PO, New Bill/Transaction, New Quotation.
-   KPI cards for document counts and other confirmed metrics.
-   Sales/amount chart only after the business definition of the metric
    is agreed.
-   Recent documents table with Action first.
-   Recent activity feed.
-   Empty states for new installations.
-   Avoid displaying payment statuses such as Paid/Partial/Unpaid until
    payment tracking is approved.

## 6. Document list pages

Apply a consistent pattern to Bills, Invoices, Delivery Challans,
Quotations and Purchase Orders: - Page title and short description. -
Search field. - Filter controls (firm, customer, date, status where
defined). - New/upload action. - Data grid with sorting, pagination and
column visibility. - **Action column must be the first column.** -
Action controls are icon-only buttons with descriptive hover/focus
tooltips. - Do not replace icon actions with text buttons in the row. -
Confirm destructive actions in a dialog. - Show linked document/PO
references where applicable.

The exact icon set and action availability depend on permissions.
Suggested icons include view, edit, print/download, duplicate (only if
duplication is approved), archive/delete and restore.

## 7. Forms and modals

Data entry should primarily use modals/popups, as requested.

-   Small forms (customer, part, service, firm contact details) use
    focused modals.
-   Larger workflows (transaction, Bill/Invoice/DC creation) use a
    spacious, scrollable modal or stepped modal.
-   Keep clear sections: document details, customer/PO, line items,
    taxes/totals, preview.
-   Use clear Cancel/Save/Next actions.
-   Warn before closing a dirty form.
-   Preserve entered data if a recoverable validation error occurs.
-   On mobile, convert large modals into full-screen dialogs.

## 8. Searchable dropdowns

All important selectors must support Select2-style search: - Firm. -
Customer. - Purchase Order. - Part. - Service. - Unit (if list is
long). - User/role where applicable.

Required behavior: - Type-to-search. - Keyboard navigation. - Clear
selection. - Loading and no-results states. - Async search for large
catalogues. - Optional create-new action when the user has permission. -
Multi-select only where the workflow requires it. - Accessible labels
and focus management.

## 9. Line-item editor

-   Add/remove part rows and service rows.
-   Searchable part/service selection.
-   Show description, quantity, unit, rate, amount and applicable tax.
-   Service rows are tax-free.
-   Recalculate totals immediately.
-   Make manual tax overrides and adjustments explicit.
-   Avoid horizontal overflow; allow a responsive stacked layout on
    small screens.

## 10. Tooltips and action buttons

-   Every icon-only action must have a tooltip and accessible
    name/aria-label.
-   Tooltips should appear on hover and keyboard focus.
-   Do not rely on tooltip alone for destructive-action confirmation.
-   Use consistent icon size, hit area and disabled state.

## 11. Motion and interaction

Use Motion for React and CSS transitions where appropriate: -
Page/content entrance with restrained stagger. - Sidebar
collapse/expand. - Modal fade/scale entrance and exit. - Dropdown
open/close. - Table row hover and selection. - Toast/notification
slide-in. - Number counters only for meaningful dashboard metrics. -
Line-item add/remove transitions.

Respect `prefers-reduced-motion`. Avoid excessive bouncing, parallax
that affects usability, constant motion, or long transitions.

## 12. Accessibility and responsiveness

-   Keyboard access to all controls.
-   Visible focus state.
-   Semantic headings and labels.
-   Adequate color contrast.
-   Dialog focus trap and return focus.
-   Screen-reader labels for icon buttons.
-   Responsive layout for desktop, tablet and mobile.
-   Desktop remains the primary productivity target.

## 13. Visual QA checklist

-   Compare every page to the selected reference image.
-   Ensure navy sidebar and gold active/primary accents are consistent.
-   Ensure no book/library visual motifs appear.
-   Ensure the first table column is Action.
-   Ensure row actions are icon-only with tooltips.
-   Ensure searchable dropdowns work by mouse and keyboard.
-   Ensure modal forms are usable at common desktop sizes and on mobile.
