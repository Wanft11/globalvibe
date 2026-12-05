export function zhihuQuestionUrl(value: string): string | undefined {
  try {
    const url = new URL(value);
    if (url.origin !== 'https://www.zhihu.com' || url.username || url.password) return;
    const path = url.pathname.match(/^\/question\/(\d{1,25})(?:\/answer\/\d{1,25})?\/?$/);
    return path ? `https://www.zhihu.com/question/${path[1]}` : undefined;
  } catch {
    return undefined;
  }
}
