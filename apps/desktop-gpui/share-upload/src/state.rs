use serde::{Deserialize, Serialize};
use std::{
    collections::BTreeMap,
    io::{self, Write},
    path::Path,
};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub(crate) struct SentPart {
    pub etag: String,
    pub size: u64,
    pub sha256: String,
}

/// What Cap Infra already holds for this recording. The parts themselves are
/// rebuilt from the recording's files, so only their fingerprints are kept.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
pub(crate) struct UploadProgress {
    pub video_id: String,
    pub cap_video_id: String,
    pub upload_id: String,
    pub parts: BTreeMap<u32, SentPart>,
    #[serde(default)]
    pub completed: bool,
}

impl UploadProgress {
    /// Unreadable progress only costs sending the parts again.
    pub fn load(path: &Path, video_id: &str) -> Self {
        std::fs::read(path)
            .ok()
            .and_then(|bytes| serde_json::from_slice::<Self>(&bytes).ok())
            .filter(|progress| progress.video_id == video_id)
            .unwrap_or_else(|| Self {
                video_id: video_id.to_string(),
                ..Self::default()
            })
    }

    pub fn emptied(&self) -> Self {
        Self {
            video_id: self.video_id.clone(),
            ..Self::default()
        }
    }

    pub fn save(&self, path: &Path) -> io::Result<()> {
        let temporary = path.with_extension("json.tmp");
        let mut file = std::fs::File::create(&temporary)?;
        file.write_all(&serde_json::to_vec(self)?)?;
        file.sync_all()?;
        drop(file);
        std::fs::rename(temporary, path)
    }
}
