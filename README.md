# Online Dice Colour Tracker

A Chrome/Chromium extension for tracking purple, blue, green, yellow, red, and orange outcomes on [Online Dice](https://www.online-dice.com/).

## Install

1. Download or clone this repository.
2. Open `chrome://extensions`, enable **Developer mode**, and choose **Load unpacked**.
3. Select this repository's folder, then open or reload Online Dice.

## Use

- Choose the previous four colours and select **Predict**. Repeated colours are allowed.
- **Use latest 4** fills the selectors from the most recently tracked outcomes.
- The extension tries to log colours when the page changes an accessible label or `data-color`/`data-result` value containing a colour name. If the site does not expose results that way, click a colour under **Log a colour manually** after each result.
- History is saved locally in the browser, limited to the latest 2,000 outcomes. **Clear saved history** removes it.

The estimate uses the tracked next-colour frequencies for matching four-colour sequences, with a small smoothing adjustment. If there are no matching sequences, it uses overall tracked frequencies. This is descriptive history, not a reliable prediction: independent or random dice rolls cannot be known in advance.
