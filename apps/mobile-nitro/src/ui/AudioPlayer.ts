import { AudioPlayer, type AudioPlayerStatus } from "app-t9uikit";

export type { AudioPlayerStatus };

export function createAudioPlayer(): AudioPlayer {
  return new AudioPlayer();
}
