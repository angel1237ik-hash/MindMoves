import firebaseConfig from '../../../firebase-applet-config.json';

export interface FirebaseStatus {
  configured: boolean;
  mode: 'cloud' | 'local-offline';
  projectId: string;
  message: string;
}

export function getFirebaseStatus(): FirebaseStatus {
  const configured = Boolean(
    firebaseConfig?.projectId &&
      firebaseConfig?.apiKey &&
      firebaseConfig?.firestoreDatabaseId &&
      firebaseConfig.projectId !== 'remixed-project-id'
  );

  if (configured) {
    return {
      configured: true,
      mode: 'cloud',
      projectId: firebaseConfig.projectId,
      message:
        'Online matches connect when you are online. Lessons, puzzles, local games, and progress are saved on this device.',
    };
  }

  return {
    configured: false,
    mode: 'local-offline',
    projectId: '',
    message:
      'Lessons, puzzles, and local games work offline on this device. Online matches are currently unavailable.',
  };
}
