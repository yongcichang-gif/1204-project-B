// Mock of appConfig/campus. Replace this adapter with the Firestore config document.
export const MOCK_CAMPUS_CONFIG = Object.freeze({
  schoolName: "國立中央大學",
  landmarkName: "工程一館入口",
  // Demonstration coordinates; confirm against the official campus map before deployment.
  latitude: 24.9683,
  longitude: 121.1944,
  walkingSpeedKmh: 4.5,
  routeFactor: 1.3,
});

export class MockConfigRepository {
  getCampus() { return structuredClone(MOCK_CAMPUS_CONFIG); }
}
