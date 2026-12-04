# Changelog

All notable changes to this project are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [1.0.5] - 2026-12-04

### Changed

- The README screenshot shows the published portfolio (70 repositories in 6 collections) instead of the first five repositories.

## [1.0.4] - 2026-12-04

### Fixed

- Roff, the man-page format GitHub detects as a language, was counted as a technology in Skills and shown in the project details. File formats that are not skills are now left out.

## [1.0.3] - 2026-12-04

### Changed

- Story lists the top 10 technologies instead of 8, under the title "Top 10 technologies", and Skills lists every technology found in the repositories instead of the first 12, so a technology used by a single project (Rust, for example) is no longer cut off by alphabetical ties.

## [1.0.2] - 2026-12-03

### Fixed

- A repository published a few minutes ago shows its release from its changelog at once.
- A repository with no release and no changelog shows the date it was created.

## [1.0.1] - 2026-12-03

### Changed

- Technology labels are read from the README badges and the detected languages of each repository. A repository topic counts only when it names a known technology. Every technology has one label, icon and colour across the page.

### Added

- Icons for jQuery, Bootstrap, Pug, Font Awesome and Elementor.

## [1.0.0] - 2026-12-03

First public release, under the MIT licence.
