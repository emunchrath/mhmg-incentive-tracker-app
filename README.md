# MHMG Incentive Tracker

A phone web app for Memorial Hermann Medical Group Employer Solutions providers. Providers log the Client Engagement and Provider Engagement events they take part in, see their progress toward the fiscal-year incentive, and send reports to management.

**Open the app:** https://emunchrath.github.io/mhmg-incentive-tracker-app/

## Install it on your phone

- **iPhone:** open the link in Safari, tap Share, then **Add to Home Screen**.
- **Android:** open the link in Chrome and tap **Install app** (or open the ⋮ menu and tap **Install app** or **Add to Home screen**).

When the app is opened in a phone browser, a banner at the top shows these steps. Once installed, it opens full screen and works without a signal.

## What it does

- **Log events** with a category, type, date (today by default), event name and details of involvement.
- **See progress** for the fiscal year (July 1 to June 30) toward the Client Engagement tiers and the Provider Engagement goal.
- **Share reports** from the Reports tab through the phone's share sheet (email, text and so on):
  - a PDF report for any month, or for a whole fiscal year
  - a CSV spreadsheet for a month or a fiscal year, which opens in Excel or Google Sheets

Each PDF starts with a color-coded summary table: one row per metric with its result, a progress bar and a status. Green means a goal is met or an item is done, amber means partway there or waiting on management, red means below Threshold, and gray means not started yet or tracked by management. A table of every event follows.

## Privacy

Everything a provider enters is saved only on their own phone, in the browser's storage. The app has no accounts and sends no data to any server, including this site. Information leaves the phone only when the provider shares a report or backup file.

Because data lives only on the phone, clearing the browser's website data deletes it. Use **Settings → Share backup file** now and then, and **Restore from backup** to move to a new phone.

Do not enter patient information.

## About this repository

This repository holds only the files the app serves, and GitHub Pages publishes them from the `main` branch. It is updated from a separate private working repository, so changes made directly here are overwritten.

PDF reports are made with [jsPDF](https://github.com/parallax/jsPDF) 2.5.2 (MIT license), included in `vendor/`.
