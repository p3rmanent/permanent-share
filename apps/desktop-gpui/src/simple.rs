//! Permanent Share is a simple recorder built on Cap. This module names what
//! stays visible; everything else is still in the code but has no way in.

use crate::{hotkeys::HotkeyAction, settings_window::Page};

/// Recording starts and stops without a chime.
pub const SOUNDS: bool = false;

pub const PAGES: &[Page] = &[
    Page::General,
    Page::Quality,
    Page::Shortcuts,
    Page::Recordings,
];

pub fn page(page: Page) -> Page {
    if PAGES.contains(&page) {
        page
    } else {
        Page::General
    }
}

pub fn hotkey(action: HotkeyAction) -> bool {
    matches!(
        action,
        HotkeyAction::StartRecording
            | HotkeyAction::StartInstantRecording
            | HotkeyAction::StopRecording
            | HotkeyAction::RestartRecording
            | HotkeyAction::TogglePauseRecording
            | HotkeyAction::OpenRecordingPicker
            | HotkeyAction::OpenRecordingPickerDisplay
            | HotkeyAction::OpenRecordingPickerWindow
            | HotkeyAction::OpenRecordingPickerArea
            | HotkeyAction::ToggleDrawing
    )
}

pub fn shortcut(key: &str) -> bool {
    HotkeyAction::from_store_key(key).is_some_and(hotkey)
}
