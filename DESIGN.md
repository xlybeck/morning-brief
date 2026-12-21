---
name: "Morning Edition"
description: "An editorial dark-mode morning briefing and personal dashboard system combining broadsheet typography, hairline-ruled paper surfaces, and subtle parallax depth."
---

## Overview

Morning Edition is a personal daily front page designed to be read over coffee at the start of the day. It blends the calm authority of a broadsheet newspaper with the precision of a personal telemetry dashboard, built for Antigravity (Vercel, Supabase, GitHub).

The aesthetic is nocturnal, minimal, and eloquent: a matte charcoal paper ground paired with alabaster ink, hairline dividers instead of heavy shadows, and a single warm amber-gold accent reserved for live signals, active states, and key metrics. Subtle multi-layer parallax ("nano-banana parallax") gives the morning masthead and atmospheric weather backdrop quiet spatial depth without ever distracting from reading speed.

## Colors

The palette rests on a deep matte charcoal ground (`#121315`) and stepped dark paper containers (`#1B1C1E` to `#292A2C`) so light text never halates. Warm amber-gold (`#F2BE71`) serves as the pinpoint signal accent, while cool slate-blue (`#A1CAFB`) is reserved for meteorological and telemetry data. Functional status colors (`success`, `warning`, `error`) are strictly semantic.

- **Surface & Paper Tiers:** `surface` (`#121315`) acts as the base broadsheet. `surface-container-low` (`#1B1C1E`) and `surface-container` (`#1F2022`) step outward subtly for structured modules, bounded by 1px `outline-variant` (`#4F4538`) hairlines.
- **Primary Accent:** Warm amber-gold (`#F2BE71`) marks live time indicators, active navigation, and primary calls to action.
- **Telemetry & Weather:** Cool slate-blue (`#A1CAFB`) anchors weather graphics and electricity spot-price thresholds.

```yaml
colors:
  primary: "#F2BE71"
  on-primary: "#442B00"
  primary-container: "#D4A359"
  on-primary-container: "#583A00"
  secondary: "#DEC29D"
  on-secondary: "#3E2D13"
  secondary-container: "#574327"
  on-secondary-container: "#CCB18D"
  tertiary: "#A1CAFB"
  on-tertiary: "#003257"
  tertiary-container: "#86AFDE"
  on-tertiary-container: "#10426B"
  error: "#FFB4AB"
  on-error: "#690005"
  error-container: "#93000A"
  on-error-container: "#FFDAD6"
  success: "#6FCF97"
  on-success: "#072112"
  warning: "#F2C94C"
  on-warning: "#2B1E00"
  background: "#121315"
  on-background: "#E3E2E4"
  surface: "#121315"
  surface-dim: "#121315"
  surface-bright: "#38393B"
  surface-container-lowest: "#0D0E10"
  surface-container-low: "#1B1C1E"
  surface-container: "#1F2022"
  surface-container-high: "#292A2C"
  surface-container-highest: "#343537"
  on-surface: "#E3E2E4"
  surface-variant: "#4F4538"
  on-surface-variant: "#D3C4B3"
  outline: "#9C8F7F"
  outline-variant: "#4F4538"
  inverse-surface: "#E3E2E4"
  inverse-on-surface: "#303032"
  inverse-primary: "#7E5713"
```

## Typography

Morning Edition uses a three-voice editorial pairing: **Cormorant** for high-contrast broadsheet display headlines and section titles, **Commissioner** for crisp, legible body copy and summaries, and **Source Code Pro** (`tabular-nums`) for timestamps, kWh prices, weather metrics, and regional wire labels.

```yaml
typography:
  display-lg:
    fontFamily: "Cormorant"
    fontSize: 52px
    fontWeight: 600
    lineHeight: 56px
    letterSpacing: -1.0px
  display-lg-mobile:
    fontFamily: "Cormorant"
    fontSize: 32px
    fontWeight: 600
    lineHeight: 36px
    letterSpacing: -0.5px
  headline-lg:
    fontFamily: "Cormorant"
    fontSize: 32px
    fontWeight: 600
    lineHeight: 38px
    letterSpacing: -0.4px
  headline-md:
    fontFamily: "Cormorant"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 30px
    letterSpacing: -0.25px
  title-md:
    fontFamily: "Commissioner"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  body-md:
    fontFamily: "Commissioner"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 22px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Commissioner"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 19px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Commissioner"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "Source Code Pro"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.8px
  mono-md:
    fontFamily: "Source Code Pro"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
```

## Layout & Spacing

The layout uses a **12-Column Editorial Broadsheet Grid** inside a `1280px` max-width container (`page-margin: 32px` on desktop, `16px` on mobile). Sections are separated by 1px horizontal hairlines (`outline-variant`) and generous vertical breathing room rather than nested boxes. A strict `4px` / `8px` spacing scale governs all internal padding and grid gutters.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 48px
  page-margin: 32px
```

## Elevation & Depth

Surfaces are completely flat and matte, with **zero cast drop shadows**. Depth is achieved through two mechanisms:
1. **Hairline Architecture:** Single-pixel (`1px`) horizontal and vertical rules in `outline-variant` (`#4F4538`) divide editorial columns, telemetry modules, and news wires like a printed ledger.
2. **Nano-Banana Parallax Layers:** The opening atmospheric masthead and weather horizon use subtle multi-plane scroll parallax (`transform: translate3d(...)`) over a dark-veiled atmospheric backdrop, creating quiet spatial depth as the user scrolls down to the news wires.

## Shapes

Paper-inspired crisp geometry with minimal corner radii: `2px`–`4px` for cards, charts, and inputs, and `9999px` strictly for status dots, live indicators, and compact filter pills.

```yaml
rounded:
  none: 0px
  sm: 2px
  DEFAULT: 4px
  md: 6px
  lg: 8px
  full: 9999px
```

## Motion & Micro-interaction

Motion is unhurried, damped, and purposeful. Scroll-linked parallax layers translate smoothly at subtle differential speeds (`0.15x` to `0.35x`), while interactive controls (checkboxes, wire filters, external links) respond within `120ms`. Respects `prefers-reduced-motion`.

```yaml
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 280ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
```

## Voice & Content Strategy

- **Tone of voice:** Crisp, calm, and journalistic — like a private morning dispatch. No exclamation marks, no motivational fluff, no SaaS buzzwords.
- **Capitalisation:** Sentence case for headlines and task items; uppercase monospace (`label-sm`) for section eyebrows, timestamps, and wire origins (`FINLAND`, `EUROPE`, `JAPAN`, `WORLD`, `YR.NO`, `FLAP NOTES`).
- **Numbers & units:** Always `tabular-nums`. Temperatures in `°C`, electricity in `c/kWh` (15-minute intervals), times in 24-hour `HH:MM` format.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Checkbox** → `@components/checkbox.html` — `checkbox-standard`, `checkbox-group`
