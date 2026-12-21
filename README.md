# Online Dice Colour Tracker

A Chrome/Chromium extension for tracking purple, blue, green, yellow, red, and orange dice on [Online Dice](https://www.online-dice.com/).

## Install

1. Download or clone this repository.
2. Open `chrome://extensions`, enable **Developer mode**, and choose **Load unpacked**.
3. Select this repository's folder, then open or reload Online Dice.

## Use

- The extension scans page text, accessible labels, and color-related data/class attributes for four-colour rolls when the page loads and when its content changes.
- Enter one four-dice roll and select **Predict next colour**. Repeated colours are allowed. The estimate uses outcomes from historical rolls that match all four entered colours; if none match, it uses overall history.
- Under **Demo: show a matching pair**, click a colour to display two matching demo dice inside the extension. This is only a local display and does not change the website or its results.
- **Use latest roll** fills the selectors from the most recently tracked roll. Select a roll and click **Add this roll to history** to record it manually.
- History is saved locally in the browser, limited to the latest 2,000 rolls. **Clear saved history** removes it.
- Automatic scanning can only read results exposed in the page's text or accessible/data/class labels. It cannot read results drawn only as pixels or canvas; use manual history entry if the page does not expose readable roll history.

The estimate counts the four colours in the roll after each matching historical roll, with a small smoothing adjustment. It is descriptive history, not a reliable prediction: independent or random dice rolls cannot be known in advance.
