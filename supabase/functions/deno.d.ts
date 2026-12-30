declare namespace Deno {
  export const env: {
    get(key: string): string | undefined;
  };
  export function serve(handler: (req: Request) => Response | Promise<Response>): void;
}

declare module "https://*" {
  export const createClient: any;
  export const jsPDF: any;
  const _default: any;
  export default _default;
}

declare module "npm:*" {
  export const createClient: any;
  const _default: any;
  export default _default;
}

declare module "jsr:*" {
  const _default: any;
  export default _default;
}
