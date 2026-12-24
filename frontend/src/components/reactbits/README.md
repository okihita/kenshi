# React Bits components vendored here

These files are copied (with only import-path-neutral edits where noted) from
[React Bits](https://reactbits.dev) — https://github.com/DavidHDev/react-bits — under the
**MIT + Commons Clause License Condition v1.0**:

> Copyright (c) 2026 David Haz — free to use as part of an application, website or product;
> you may not sell, sublicense or redistribute the components themselves (alone, in a bundle
> or as a ported version). Full text: https://github.com/DavidHDev/react-bits/blob/main/LICENSE.md

| File | React Bits source | Used in Kenshi for |
|---|---|---|
| `CountUp.tsx` | `src/ts-tailwind/TextAnimations/CountUp/CountUp.tsx` | Small count-up figures on AI Box stat tiles and agent result tiles |
| `RubberSegment.tsx` | `src/ts-tailwind/Micro/RubberSegment/RubberSegment.tsx` | Vendored; no current call site after AI Box intake became file-only |
| `StatusMark.tsx` | `src/ts-tailwind/Micro/StatusMark/StatusMark.tsx` | Agent step states in AI Box (pending / running / done / failed) |
| `HoldButton.tsx` | `src/ts-tailwind/Micro/HoldButton/HoldButton.tsx` | Press-and-hold confirmation before a 24-hour journal reversal |
| `SlideCommit.tsx` | `src/ts-tailwind/Micro/SlideCommit/SlideCommit.tsx` | Slide-to-confirm for destructive "Reset data demo" in Pengaturan |
| `CountMoney.tsx` | Kenshi formatting wrapper | Renders rupiah balances as the exact `formatIDR` string immediately — money never animates through wrong intermediate figures |
| `CountStat.tsx` | Kenshi wrapper around `CountUp` | Non-financial integer counters with a wall-clock settle fallback for headless / reduced-motion contexts |

Dependencies added for them: `motion`, `@hugeicons/react`, `@hugeicons/core-free-icons`.
All props (colours, radii, sizes) are tuned at the call sites to match the Kenshi banking
ledger theme. Two source files carry additive, backwards-compatible edits for Bahasa
Indonesia accessibility copy — `HoldButton.hint`, `StatusMark.texts` (defaults unchanged). All
other component code is unmodified. `FoldSend` was retired when the Tanya composer moved to the
shadcn `InputGroup` send button.
