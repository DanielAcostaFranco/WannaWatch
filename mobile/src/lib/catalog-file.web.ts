// On the web the browser's HTTP cache does this job.
export async function readCatalog(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Catalog ${response.status}`);
  return response.text();
}
