# LeetAnalyze — Privacy Policy

Last updated: 17-08-2026

## What LeetAnalyze does

LeetAnalyze is a Chrome extension that reads your own LeetCode submission
history (from your own logged-in browser session) and generates a coaching
analysis using an AI model, via an API key you provide.

## What data is read

- Your LeetCode username, submission history (problem titles, difficulty,
  tags, timestamps, and pass/fail status), and public profile statistics.
- This is read directly from leetcode.com using your browser's own logged-in
  session. LeetAnalyze does not ask for or store your LeetCode password.

## Where that data goes

- A summarized, filtered version of your submission history (problem
  titles, difficulty, tags, and attempt/failure patterns — never your
  actual submitted code) is sent to NVIDIA's hosted AI API
  (integrate.api.nvidia.com) to generate your coaching report.
- This request is authenticated with the NVIDIA API key you enter yourself
  in the extension's Settings page. That key, and the LeetCode data used to
  build each report, are sent only to NVIDIA — never to any server operated
  by LeetAnalyze's developer, because LeetAnalyze has no backend server.
- Your NVIDIA API key is stored only in your browser's local extension
  storage (chrome.storage.local) and is never transmitted anywhere except
  to NVIDIA's API.

## What is stored, and where

- Your generated coaching report (submission summary + AI analysis text)
  and your NVIDIA API key are stored locally in your browser via
  chrome.storage.local. This data is not synced to any external server and
  is only accessible to you, in your own browser.

## Third parties involved

- **LeetCode** — the source of your submission data, read via your own
  authenticated session.
- **NVIDIA (build.nvidia.com / integrate.api.nvidia.com)** — processes your
  filtered submission summary to generate the coaching text, under your own
  NVIDIA account and their own privacy policy and terms.

## What LeetAnalyze does not do

- Does not collect, transmit, or store your LeetCode password.
- Does not run any server that receives or stores your data — all
  processing happens in your browser or directly between your browser and
  NVIDIA's API.
- Does not sell or share your data with advertisers or any party other
  than NVIDIA, and only for the purpose of generating your report.

## Uninstalling

Removing the extension deletes all locally stored data (API key, saved
reports) from your browser. Nothing persists elsewhere, since there is no
backend server.

## Contact

samanvith1404@gmail.com
