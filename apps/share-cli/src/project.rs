use std::path::{Path, PathBuf};

pub fn output_file(project: &Path) -> PathBuf {
    project.join("content").join("output.mp4")
}

pub fn validate_project(project: &Path) -> Result<(), String> {
    crate::instant_integrity::require_complete(project)?;
    match std::fs::metadata(output_file(project)) {
        Ok(file) if file.len() > 0 => Ok(()),
        _ => Err(format!(
            "The recording in {} has no finished video",
            project.display()
        )),
    }
}
