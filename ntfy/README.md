# ntfy notification spec

Use this spec when you write a program that sends notifications with [ntfy.sh](https://ntfy.sh).
The notifications go to the iPhone, and from the iPhone to a smartwatch.
A small watch screen shows less text than the phone. Write each notification for the smallest screen that receives it.

## Files

| File | Contents |
|------|----------|
| `README.md` | General rules for all devices. Common safe limits. |
| `devices/<device>.md` | Measured limits and rules for 1 device. |
| `devices/_template.md` | Template for a new device. |

## Common safe limits

Use these limits when you do not know which device receives the notification.
Each value is the smallest value of all the device files.

| Item | Limit | From device |
|------|-------|-------------|
| Title | 12 characters (9 characters with tags) | Garmin Instinct Crossover Solar |
| Message, first screen | 2 lines × 15 characters | Garmin Instinct Crossover Solar |
| Message, total | No limit found. The device shows the rest in a scroll view. | Garmin Instinct Crossover Solar |

When you add a device file, update this table.

## General rules

1. Put the most important data first, in the title and in the message.
2. Keep the title in the limit. A device cuts a long title and does not show the full title.
3. Use `\n` in the message to set the line breaks.
4. Use short units, for example `-10°C`, `W 12km/h`, `85/100`.
5. Always send a title. When the title is empty, ntfy uses the topic name as the title.
6. Send ntfy tags only when the icon is necessary. Emoji tags go in front of the title and use title space.
7. Do not use Markdown. The iOS app and the watches show the Markdown characters as text.
8. Do not put the topic name in a program, a log or a commit. The topic name is the password of the channel.

## ntfy fields

The JSON API is `POST https://ntfy.sh/` with a JSON body. Source: [ntfy publish docs](https://docs.ntfy.sh/publish/).

| JSON field | Shows on iPhone | Shows on watch | Note |
|------------|-----------------|----------------|------|
| `topic` | Not shown | Not shown | Channel name. Keep it secret. |
| `title` | Notification title | Title line | If empty, ntfy uses the topic name. |
| `message` | Notification body | Message lines | |
| `tags` | Emoji before the title. Other words show as labels. | Emoji before the title | Only words that are [emoji short codes](https://docs.ntfy.sh/emojis/) become emoji. |
| `priority` | 1 to 5. Priority 4 and 5 can break through Focus mode. | Not shown | |
| `click`, `actions`, `attach` | Tap action, buttons, file | Not shown | Not tested on watches. |

## Delivery path on iPhone

ntfy server → ntfy iOS app → iOS notification → watch.

The watch reads the notification directly from iOS over Bluetooth (Apple Notification Center Service). The watch app on the phone does not change the text.
The iOS notification settings for the ntfy app control which notifications go to the watch.

## Add a device

1. Copy `devices/_template.md` to `devices/<maker>-<model>.md`.
2. Send test notifications to a private test topic. Use 1 notification for each case:
   - a ruler title: `1234567890ABCDEFGHIJ`
   - wide and narrow characters: `WWWW…`, `mmmm…`, `iiii…`
   - a long message without `\n`, to see the wrap behavior
   - a short real message with `\n`
   - the same message with 2 emoji tags
   - a message of more than 450 characters
3. Take a photo of the first screen and of the detail view of each notification.
4. Write the measured values in the device file.
5. Update the common safe limits table in this file.
