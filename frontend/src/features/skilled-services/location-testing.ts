/** Next dev forces NODE_ENV, so the configured .env mode must also opt in. */
export const locationTestingEnabled =
  process.env.NODE_ENV === "development" &&
  process.env.NEXT_PUBLIC_LOCATION_TESTING_ENABLED === "true";
