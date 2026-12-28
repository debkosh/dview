---
title: Tide clock
---
# Tide clock

Shows the next high and low water for one harbour, on a small screen by the door. It reads a [table of stations](https://harbour.example/stations) and needs **no account**. See [Settings](#settings), or https://harbour.example.

![A tide clock on a wall](https://harbour.example/clock.png)

## Start it

```sh
git clone https://harbour.example/tide-clock
cd tide-clock
make run STATION=whitby # and a line that is long enough to need scrolling sideways inside its own box
```

## Settings

| Name | What it does |
|---|---|
| `STATION` | The harbour to show |
| `UNITS` | Metres or feet |

- Times are the harbour's own.
- Heights are above chart datum.
  - Low water can be below it.
- [ ] Tell summer time from winter
- [x] Show the *next* tide

> Never cross on a rising tide.

### HTML is only words

<script>document.title = 'ran'</script>
<img src=x onerror="document.title='ran'">

[A link that would run](javascript:document.title='ran')

## Settings

A second heading of the same name.

## When it is wrong

Strong wind can hold the water back for an hour or more. 高潮は一日に二度。
