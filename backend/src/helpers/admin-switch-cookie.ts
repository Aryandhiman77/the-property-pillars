import {env} from "../config/env.js";
export const adminSwitchCookie="tpp_admin_switch";
export const adminSwitchCookieOptions={httpOnly:true,secure:env.NODE_ENV==="production",sameSite:"strict" as const,path:"/api/v1"};
