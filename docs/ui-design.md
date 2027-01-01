# UI design

- Use the [shared UI colors](../src/style.css) for status and controls. Cream marks ordinary text and counters, gold highlights actions, selections and rewards, and leaf green marks completed objectives and learned upgrades. Keep faction art, magic effects and [combat team colors](rendering.md) distinct.
- **One tap, one action.** The first tap on an enabled control performs its action. Reserve hover for the mouse. Keep details accessible by touch and keyboard. In [Upgrades](game-design.md#endless-progression-between-sessions), one tap selects a skill and **Buy** confirms the purchase.
- **Show [tooltips](../src/input/tooltips.ts) immediately** on mouse hover and keyboard focus. Use `data-tooltip` for the heading, `aria-description` for details and `aria-keyshortcuts` for the key. Keep clicks, dragging and touch actions unobstructed.
- Keep keyboard navigation and omit focus rings on buttons. Reserve button highlights for gameplay state, hover and onboarding.
- Use the [game dropdown](../src/input/dropdown.ts) for single-choice lists. Keep dropdowns and expandable rows free of focus rings and inset the shared pixel arrow from the right edge.
- **Keep panels steady.** Reserve space so changes to values, descriptions and selections never resize or move panels or their controls. When a counter goes from 9 to 10, only the number should change.
- **Adapt to the screen.** Adjust the layout when the viewport changes size or orientation. Within each layout, wrap or scroll long content inside its allotted space.
- **Keep [save file transfers](save-files.md) in Settings.** Show the save date and progress before replacing a campaign. Give Cancel initial focus and require an explicit confirmation.
- **Keep [Upgrades](../src/input/upgrade-camera.ts) within the viewport.** Keep the wheel in logical coordinates and [project visible content](../src/input/upgrade-projection.ts) into fixed-size layers. Pan with WASD or the arrow keys as on the world map. Batch keyboard, pinch and drag updates once per frame. Keep offscreen controls reachable by keyboard.
