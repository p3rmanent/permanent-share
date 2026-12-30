//! Sends a recording to Permanent Share: one video file per recording, in
//! parts, while it is still being recorded.

pub mod api;
pub mod combine;
mod state;
pub mod upload;

pub use api::{Client, CreatedVideo, Error, Me, Video, VideoState};
pub use combine::{Combiner, Segment, Track};
pub use upload::{Finish, Options, Source, upload};
