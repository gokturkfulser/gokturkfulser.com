// Worker çalışma zamanının (workerd) tarayıcı DOM tiplerinde olmayan parçaları; yalnızca kullandığımız yüzey.
interface Fetcher {
  fetch(input: Request | URL | string, init?: RequestInit): Promise<Response>;
}

interface HTMLRewriterElement {
  setAttribute(name: string, value: string): HTMLRewriterElement;
  setInnerContent(content: string, options?: { html?: boolean }): HTMLRewriterElement;
  append(content: string, options?: { html?: boolean }): HTMLRewriterElement;
}

declare class HTMLRewriter {
  on(selector: string, handlers: { element?(el: HTMLRewriterElement): void }): HTMLRewriter;
  transform(response: Response): Response;
}
