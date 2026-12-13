import { homepage } from "@/package.json";

export const WEBSITE_URL = process.env.NEXT_PUBLIC_WEBSITE_URL?.replace(/\/$/, "") ?? homepage;
export const PERSONAL_GITHUB_URL = "https://github.com/Dru-429";
export const PROJECT_GITHUB_URL = "https://github.com/Dru-429/Terminal-invaders";
export const PROJECT_NPM_URL = "https://www.npmjs.com/package/terminal-invaders";
export const PERSONAL_X_URL = "https://x.com/10xdhruv";
export const PERSONAL_LINKEDIN_URL = "https://www.linkedin.com/in/dhruvsahoo/";
export const PERSONAL_PORTFOLIO_URL = "https://www.dhruvx.studio/";
export const INSTALL_CLI = "npm install -g terminal-invaders@latest"


