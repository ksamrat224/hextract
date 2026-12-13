import { defineConfig } from "@playwright/test";
// Public devnet configuration for Node-side client tests; servers override mode flags below.
process.env.NEXT_PUBLIC_GAME_PROGRAM_ID ??=
  "BenkDp3MuSNQshYqTC7PyiWvpBsCQTT5LX6EGYWCQhvj";
process.env.NEXT_PUBLIC_NETWORK ??= "devnet";
process.env.NEXT_PUBLIC_HUNT_V5_ENABLED ??= "true";
process.env.NEXT_PUBLIC_HUNT_V6_ENABLED = "false";
export default defineConfig({
  testDir: "./tests",
  fullyParallel: true,
  timeout: 30000,
  use: { baseURL: "http://localhost:3200", trace: "retain-on-failure" },
  webServer: [
    {
      command:
        "NEXT_TEST_DIST=.next-quest-tests NEXT_PUBLIC_EXTRACTION_3D_PRACTICE_ENABLED=false NEXT_PUBLIC_STAKED_EXTRACTION_V2_ENABLED=false NEXT_PUBLIC_WAGER_V3_ENABLED=true NEXT_PUBLIC_QUEST_V4_ENABLED=true NEXT_PUBLIC_HUNT_V5_ENABLED=true NEXT_PUBLIC_HUNT_V6_ENABLED=false NEXT_PUBLIC_HUNT_SESSION_CONTROL_ENABLED=true NEXT_PUBLIC_EXTRACTION_COMPETITION_ENABLED=true NEXT_PUBLIC_EXTRACTION_EVENT=De3ZWpVeczXNLQfxvxd5MVMmivokNpqW1jQ3j77y2A8b NEXT_PUBLIC_EXTRACTION_ORGANIZER=FcrKifd5HL356zXZ8agnsMSyLdFZgox65Jxe4JTC3avr npm run dev -- --hostname localhost --port 3102",
      url: "http://localhost:3102",
      reuseExistingServer: !process.env.CI,
      timeout: 120000,
    },
    {
      command:
        "NEXT_TEST_DIST=.next-practice-tests NEXT_PUBLIC_EXTRACTION_3D_PRACTICE_ENABLED=false NEXT_PUBLIC_STAKED_EXTRACTION_V2_ENABLED=false NEXT_PUBLIC_WAGER_V3_ENABLED=false NEXT_PUBLIC_QUEST_V4_ENABLED=false NEXT_PUBLIC_HUNT_V5_ENABLED=false NEXT_PUBLIC_HUNT_V6_ENABLED=false npm run dev -- --hostname localhost --port 3200",
      url: "http://localhost:3200",
      reuseExistingServer: !process.env.CI,
      timeout: 120000,
    },
    {
      command:
        "NEXT_TEST_DIST=.next-wager-tests NEXT_PUBLIC_EXTRACTION_3D_PRACTICE_ENABLED=false NEXT_PUBLIC_STAKED_EXTRACTION_V2_ENABLED=false NEXT_PUBLIC_WAGER_V3_ENABLED=true NEXT_PUBLIC_QUEST_V4_ENABLED=false NEXT_PUBLIC_HUNT_V5_ENABLED=false NEXT_PUBLIC_HUNT_V6_ENABLED=false npm run dev -- --hostname localhost --port 3100",
      url: "http://localhost:3100",
      reuseExistingServer: !process.env.CI,
      timeout: 120000,
    },
    {
      command:
        "NEXT_TEST_DIST=.next-staked-ui-tests NEXT_PUBLIC_EXTRACTION_3D_PRACTICE_ENABLED=false NEXT_PUBLIC_STAKED_EXTRACTION_V2_ENABLED=true npm run dev -- --hostname localhost --port 3244",
      url: "http://localhost:3244",
      reuseExistingServer: !process.env.CI,
      timeout: 120000,
    },
    {
      command:
        "NEXT_TEST_DIST=.next-three-tests NEXT_PUBLIC_STAKED_EXTRACTION_V2_ENABLED=false NEXT_PUBLIC_EXTRACTION_3D_PRACTICE_ENABLED=true npm run dev -- --hostname localhost --port 3256",
      url: "http://localhost:3256",
      reuseExistingServer: !process.env.CI,
      timeout: 120000,
    },
  ],
});
