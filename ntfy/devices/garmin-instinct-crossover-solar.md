# Garmin Instinct Crossover Solar

Measured: 2026-12-01. Phone: iPhone. ntfy app: iOS. Device firmware: not recorded.
Each case was tested 1 time.

## Device

- Screen: 176 × 176 px, monochrome MIP (memory-in-pixel), approximately 23 × 23 mm, semi-octagon shape.
- Analog hands go through a hole in the center of the screen. For a notification, the hands move to 9 and 3 (a flat line across the center). The title shows above the hands. The message shows below the hands.
- The bezel and the `6` marker hide the bottom of the screen.
- Garmin does not publish character or line limits. The watch firmware draws the notification, not Connect IQ.

## Delivery path

The watch reads the notification directly from iOS over Bluetooth (Apple Notification Center Service). Garmin Connect does not change the text.
On Android, the Garmin Connect app copies the title and the text to the watch. Android was not tested.

## Limits

### First screen

| Field | Lines | Characters per line | When too long |
|-------|-------|---------------------|---------------|
| `title` | 1 | 12 (normal text), 8 (all `W`) | Cut with `...`. |
| `message` | 2 fully visible. The 3rd line is half hidden by the bezel. | approximately 15 (normal text), 11 (all `m`) | Wraps to more lines. |

### Detail view

Press START on the notification. The title and the message scroll as one text with UP/DOWN. Lines show above and below the hands. All of the message is readable.

### Wrap behavior

- The message wraps at word boundaries.
- A word that is longer than the line is broken with a hyphen (`-`).
- The font is proportional. Wide characters (`W`, `m`, capitals) use more space. Narrow characters (`i`, `1`, `:`) use less space.

### ntfy tags

ntfy adds the tag emojis to the start of the title. The watch shows them as icons (`warning` → `⚠`). When the watch font does not have the emoji, it shows a circle `○` (`sunny`). 2 tags use approximately 3 characters of the title.

## Rules

1. Keep the title to 12 characters or fewer. Use fewer characters when the title has many capitals or wide letters.
2. With tags, keep the title to 9 characters or fewer.
3. Put the most important data in the first 2 lines of the message (2 × 15 characters).
4. Use `\n` to set the line breaks. Make each line 15 characters or fewer.

Good example:

```json
{"title": "10:30 85/100", "message": "Clear -10°C\nW 12km/h\nSun til 14:20"}
```

## Measured evidence

| Sent | Shown on first screen |
|------|-----------------------|
| title `10:30 85/100` (12 characters) | `10:30 85/100`, full |
| title `Rooftop 10:30 · 85/100` | `Rooftop 10:30...` |
| title `WWWWWWWWWWWWWWWWWWWW` | `WWWWWWWW...` |
| title `10:30 85/100`, tags `sunny,warning` | `○⚠ 10:30 85/1...` |
| message `Clear sky -10°C wind W 12 km/h gusts 30 km/h ...` (no `\n`) | `Clear sky -10°C` / `wind W 12 km/h` / `gusts 30 km/h` (half hidden) |
| message 20 × `m` | `mmmmmmmmmmm-` / `mmmmmmmmm` |
| message `Clear -10°C\nW 12km/h\nSun til 14:20\nUV 1` | `Clear -10°C` / `W 12km/h` / `Sun til 14:20` (half hidden) |

## Not verified

- The font pixel height.
- Whether the detail view cuts a message of more than 450 characters.
- Romanian diacritics (`ș ț ă î â`) and emoji in the message.
- The effect of the iOS setting "Show Previews". If it is "Never", the message possibly does not get to the watch.
- Android.

## Sources

- [Garmin Connect IQ compatible devices](https://developer.garmin.com/connect-iq/compatible-devices/): 176 × 176 semi-octagon MIP screen.
- [Android Central review](https://www.androidcentral.com/wearables/garmin-instinct-crossover-review): the hands move to 3 and 9 for a notification, long messages are cut, the side buttons show the full text.
- [91mobiles review](https://www.91mobiles.com/hub/garmin-instinct-crossover-review/): the hands move to 9:15 for a notification.
- [Trusted Reviews](https://www.trustedreviews.com/reviews/garmin-instinct-crossover): notification text shows above and below the hands.
- [Garmin forum: full notification title](https://forums.garmin.com/developer/connect-iq/f/discussion/230921/is-there-a-possibility-to-see-the-full-title-of-notification): the firmware cuts long titles (11 characters on vivoactive 3).
- [Conveyor README](https://github.com/SilverTuxedo/Conveyor): on Android, Garmin Connect copies title and text 1:1, and the watch cuts long titles.
- [ntfy publish docs](https://docs.ntfy.sh/publish/): tag emojis go before the title, the topic is the default title.
