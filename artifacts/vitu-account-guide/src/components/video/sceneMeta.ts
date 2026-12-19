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
  website_home: { title: 'Website Home', filePath: 'src/components/video/video_scenes/Scene1.tsx' },
  open_sign_in: { title: 'Open Sign In', filePath: 'src/components/video/video_scenes/Scene2.tsx' },
  sign_in_options: { title: 'Sign-in options', filePath: 'src/components/video/video_scenes/Scene3.tsx' },
  email_sign_in: { title: 'Email sign-in', filePath: 'src/components/video/video_scenes/Scene4.tsx' },
  post_sign_in_route: { title: 'Post-sign-in route', filePath: 'src/components/video/video_scenes/Scene5.tsx' },
  profile: { title: 'My Profile', filePath: 'src/components/video/video_scenes/Scene6.tsx' },
};
