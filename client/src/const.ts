// Independent SAM NEWS deployment uses GitHub OAuth for administrator sign-in.
export { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";

export const startLogin = () => {
  window.location.href = "/api/auth/github";
};
