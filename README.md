# Attendance Tracker

An offline, single-file web app for pharmacy managers who track staff attendance: tardies, call-outs, no-shows, early leaves and PTO. Open `attendance/attendance-tracker.html` in Chrome or Edge by double-clicking it. No internet connection is needed.

What it does:

- keeps a list of employees, sites and managers,
- reads the weekly schedule spreadsheet and suggests attendance events from schedule comments (for example "CO" for a call-out),
- scores attendance points over a rolling 12 months and shows warning levels,
- imports a staff list export (Workday format) and staff photos,
- keeps doctor's notes and an audit log,
- saves everything to a folder you pick, with backups.

All dates and times are shown in your computer's local time.

Built as a SAW (Stand-Alone Website: one offline HTML file) with [SAW Toolkit](https://github.com/jgo-builder/saw-toolkit).

## Try it

The `attendance/` folder includes fictional sample files: `attendance-data.SAMPLE.json`, `schedule.SAMPLE.xlsx` and `workday.SAMPLE.zip`. Load them from the app to see how it works.

## Policies

The Policies screen shows **sample policy text** written for this public copy. It is not a real employer's policy. To use your own policy, edit `attendance/policies.js` and keep the section ids, because the app links its rules to those ids. Then rebuild.

## Build from source

Needs Node.js 18 or newer.

    cd attendance
    node build.js        # writes attendance-tracker.html

## Tests

    cd attendance
    node build.js
    node rules.test.js                                   # rule and calculation tests
    node -r ./clickthrough.clock-shift.js clickthrough.test.js file://$PWD/attendance-tracker.html /tmp/att-out   # browser test (clock set to the sample week), needs Google Chrome (set CHROME if it is somewhere else)

## Your data stays on your computer

Employee names, attendance records and notes are stored in the browser and in the folder you pick. Nothing is uploaded. Attendance records are sensitive staff information, so keep backups private.

## License

Copyright (C) 2026 the Attendance Tracker authors.

This project is free software, released under the GNU General Public License v3.0 or later. You may use, copy, change and share it. If you share a changed version, it must also be released under the GPL with its source. See [LICENSE](LICENSE) for the full terms.

Maintained by the Attendance Tracker authors.
