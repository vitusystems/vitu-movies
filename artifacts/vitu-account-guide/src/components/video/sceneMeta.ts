// Optional scene metadata for Replit workspace integrations. When the
// workspace's scene controls are enabled for this project, a viewer's click on
// a scene segment scopes their next chat request to that scene's source file.
// Fill one entry per SCENE_DURATIONS key in VideoTemplate.tsx only when a
// skill reference asks for it; otherwise leave the map empty. Scenes missing
// from the map still play and can be jumped to.
//
// Example:
//   export const SCENE_DETAILS: Record<string, SceneDetails> = {
//     open: { title: 'Intro', filePath: 'src/components/video/video_scenes/Scene1.tsx' },
//   };

export interface SceneDetails {
  title: string;
  filePath: string;
}

export const SCENE_DETAILS: Record<string, SceneDetails> = {
  intro: { title: 'App launch', filePath: 'src/components/video/video_scenes/Scene1.tsx' },
  home: { title: 'Home', filePath: 'src/components/video/video_scenes/Scene2.tsx' },
  guest_profile: { title: 'Guest profile', filePath: 'src/components/video/video_scenes/Scene3.tsx' },
  sign_in: { title: 'Sign-in screen', filePath: 'src/components/video/video_scenes/Scene4.tsx' },
  sign_in_action: { title: 'Choose sign-in method', filePath: 'src/components/video/video_scenes/Scene5.tsx' },
  profile: { title: 'Profile', filePath: 'src/components/video/video_scenes/Scene6.tsx' },
};
