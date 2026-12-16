import { z } from "zod";
import { isIP } from "node:net";
import { loadApiEnvironment, readConfiguredEnvironmentMode } from "./load-environment.js";
import { shouldPreviewVerificationCode } from "./verification-mode.js";

const booleanFromString = z.preprocess((value) => {
  if (typeof value === "boolean") return value;
  if (typeof value !== "string") return value;
  return value.trim().toLowerCase() === "true";
}, z.boolean());

const optionalNonEmptyString = (minimum = 1) =>
  z.preprocess(
    (value) =>
      typeof value === "string" && value.trim() === "" ? undefined : value,
    z.string().trim().min(minimum).optional(),
  );

const TEST_JWT_SECRET =
  "test-only-jwt-secret-never-use-outside-automated-tests-2026";

const environmentFields = z.object({
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    API_HOST: z.string().min(1).default("127.0.0.1"),
    API_PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
    LOCAL_ACCOUNT_SWITCH_ENABLED: booleanFromString.default(false),
    ADMIN_ACCOUNT_SWITCH_ENABLED: booleanFromString.default(false),
    ADMIN_ACCOUNT_SWITCH_ACCOUNTS: z.string().default("[]"),
    MAPBOX_GEOCODING_TOKEN: optionalNonEmptyString(),
    REDIS_URL: optionalNonEmptyString(),
    ROUTING_PROVIDER: z.literal("osrm").default("osrm"),
    OSRM_BASE_URL: z.string().url().default("http://127.0.0.1:5000").refine(value=>{try{const url=new URL(value),host=url.hostname;const privateIpv4=isIP(host)===4&&(/^127\./.test(host)||/^10\./.test(host)||/^192\.168\./.test(host)||/^172\.(1[6-9]|2\d|3[01])\./.test(host));return ["http:","https:"].includes(url.protocol)&&!url.search&&!url.hash&&!url.username&&!url.password&&(host==="localhost"||host==="[::1]"||privateIpv4||/^[a-z][a-z0-9-]*$/.test(host)||host.endsWith(".internal"));}catch{return false;}},"OSRM must use a private/loopback routing host"),
    OSRM_ROUTING_PROFILE: z.literal("driving").default("driving"),
    OSRM_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(500).max(15000).default(5000),
    OSRM_MAX_CONCURRENCY: z.coerce.number().int().min(1).max(8).default(2),
    SERVICE_OTP_SECRET: optionalNonEmptyString(32),
    SKILLED_WORKER_INSTANT_SERVICE_ENABLED: booleanFromString.default(false),
    SKILLED_WORKER_GPS_INTERVAL_MS: z.coerce.number().int().min(1000).default(2000),
    SKILLED_WORKER_GPS_TARGET_ACCURACY_METERS: z.coerce.number().positive().max(50).default(20),
    SKILLED_WORKER_GPS_MAX_ACCURACY_METERS: z.coerce.number().positive().max(100).default(50),
    SKILLED_WORKER_TRACKING_MAX_ACCURACY_METERS: z.coerce.number().min(50).max(1000).default(250),
    SKILLED_WORKER_GPS_MAX_AGE_MS: z.coerce.number().int().min(10000).max(120000).default(60000),
    SKILLED_WORKER_PRIVATE_LOCATION_DAYS: z.coerce.number().int().min(1).max(90).default(30),
    SKILLED_WORKER_HEARTBEAT_INTERVAL_MS: z.coerce.number().int().min(10000).max(20000).default(15000),
    SKILLED_WORKER_ROUTE_REFRESH_MS: z.coerce.number().int().min(30000).default(60000),
    SKILLED_WORKER_TRACKING_STALE_MS: z.coerce.number().int().min(15000).default(30000),
    SKILLED_WORKER_TRACKING_OFFLINE_MS: z.coerce.number().int().min(30000).default(90000),
    SKILLED_WORKER_LOCATION_TTL_SECONDS: z.coerce.number().int().min(30).max(300).default(120),
    SKILLED_WORKER_OTP_EXPIRY_SECONDS: z.coerce.number().int().min(60).max(172800).default(86400),
    SKILLED_WORKER_OTP_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(5),
    SKILLED_WORKER_ARRIVAL_RADIUS_METERS: z.coerce.number().int().min(25).max(1000).default(300),
    UPLOAD_ROOT: optionalNonEmptyString(),
    MEDIA_IMAGE_MAX_MB: z.coerce.number().min(0.1).max(32).default(8),
    MEDIA_VIDEO_MAX_MB: z.coerce.number().min(0.5).max(250).default(100),
    MEDIA_IMAGE_INPUT_MAX_MB: z.coerce.number().min(1).max(256).default(32),
    MEDIA_VIDEO_INPUT_MAX_MB: z.coerce.number().min(1).max(1024).default(250),
    FFMPEG_PATH: optionalNonEmptyString(),
    FFPROBE_PATH: optionalNonEmptyString(),
    MAP_LEAD_DATA_KEY: optionalNonEmptyString(32),
    NEARBY_PLACES_OVERPASS_URL: z.preprocess(
      (value) => typeof value === "string" && !value.trim() ? undefined : value,
      z.string().trim().url().refine((value) => /^https?:\/\//i.test(value), "Use an HTTP or HTTPS Overpass endpoint").optional(),
    ),
    DATABASE_URL: z
      .string()
      .min(1)
      .default(
        "postgresql://postgres:password@127.0.0.1:55432/the-property-pillar?schema=public",
      )
      .refine((value) => /^postgres(?:ql)?:\/\//i.test(value), {
        message: "DATABASE_URL must be a PostgreSQL connection URL",
      }),
    PUBLIC_TENANT_ID: z
      .string()
      .trim()
      .min(8)
      .max(100)
      .default("the-property-pillar-marketplace"),
    CORS_ORIGINS: z
      .string()
      .default("http://localhost:3000,http://127.0.0.1:3000"),
    JWT_SECRET: z.string().min(32).max(1024).optional(),
    JWT_ISSUER: z
      .string()
      .trim()
      .min(3)
      .max(200)
      .default("the-property-pillar-api"),
    JWT_AUDIENCE: z
      .string()
      .trim()
      .min(3)
      .max(200)
      .default("the-property-pillar-web"),
    GOOGLE_OAUTH_CLIENT_ID: optionalNonEmptyString(),
    GOOGLE_OAUTH_CLIENT_SECRET: optionalNonEmptyString(),
    GOOGLE_OAUTH_REDIRECT_URI: optionalNonEmptyString(),
    GOOGLE_OAUTH_READ_PHONE: booleanFromString.default(true),
    GOOGLE_TRANSLATION_API_KEY: optionalNonEmptyString(),
    GEMINI_API_KEY: optionalNonEmptyString(),
    GEMINI_MODERATION_MODEL: z.string().regex(/^[a-zA-Z0-9.-]+$/).default("gemini-3.5-flash-lite"),
    TWILIO_ACCOUNT_SID: optionalNonEmptyString(),
    TWILIO_AUTH_TOKEN: optionalNonEmptyString(),
    TWILIO_MESSAGING_SERVICE_SID: optionalNonEmptyString(),
    JWT_CLOCK_TOLERANCE_SECONDS: z.coerce
      .number()
      .int()
      .min(0)
      .max(60)
      .default(5),
    RAZORPAY_KEY_ID: optionalNonEmptyString(),
    RAZORPAY_KEY_SECRET: optionalNonEmptyString(),
    RAZORPAY_WEBHOOK_SECRET: optionalNonEmptyString(16),
    BILLING_CONFIG_FILE: optionalNonEmptyString(),
    SESSION_COOKIE_NAME: z.string().min(1).default("tpp_session"),
    SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(30).default(7),
    SMTP_HOST: optionalNonEmptyString(),
    SMTP_PORT: z.coerce.number().int().min(1).max(65_535).default(587),
    SMTP_USER: optionalNonEmptyString(),
    SMTP_PASSWORD: optionalNonEmptyString(),
    SMTP_FROM: optionalNonEmptyString(),
    NEXT_PUBLIC_SITE_URL: optionalNonEmptyString(),
    RATE_LIMIT_WINDOW_MS: z.coerce
      .number()
      .int()
      .min(10_000)
      .max(3_600_000)
      .default(60_000),
    RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(10_000).default(120),
    AUTH_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(500).default(20),
    TRUST_PROXY: booleanFromString.default(false),
  });

loadApiEnvironment([...Object.keys(environmentFields.shape), "ALLOW_ADMIN_BOOTSTRAP", "ADMIN_USERNAME", "ADMIN_NAME", "ADMIN_EMAIL", "ADMIN_PASSWORD"]);

const environmentSchema = environmentFields
  .superRefine((value, context) => {
    for (const [input, output] of [["MEDIA_IMAGE_INPUT_MAX_MB", "MEDIA_IMAGE_MAX_MB"], ["MEDIA_VIDEO_INPUT_MAX_MB", "MEDIA_VIDEO_MAX_MB"]] as const) {
      if (value[input] < value[output]) context.addIssue({code: "custom", path: [input], message: "The input limit must be at least the saved file limit"});
    }
    if (value.NODE_ENV !== "test" && !value.JWT_SECRET) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["JWT_SECRET"],
        message:
          "JWT_SECRET is required outside tests and must contain at least 32 characters",
      });
    }
  })
  .transform((value) => ({
    ...value,
    verificationPreviewEnabled:shouldPreviewVerificationCode(value.NODE_ENV,readConfiguredEnvironmentMode()),
    locationTestingEnabled:value.NODE_ENV==="development"&&readConfiguredEnvironmentMode()==="development",
    JWT_SECRET: value.JWT_SECRET ?? TEST_JWT_SECRET,
    allowedOrigins: value.CORS_ORIGINS.split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
  }));

const result = environmentSchema.safeParse(process.env);

if (!result.success) {
  const summary = result.error.issues
    .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
    .join("; ");
  throw new Error(`Invalid API environment: ${summary}`);
}

export const env = result.data;
export type Environment = typeof env;
