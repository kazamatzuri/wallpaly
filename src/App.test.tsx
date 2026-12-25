import React from "react";
import ReactDOM from "react-dom";
import App from "./App";

// jsdom has no canvas; the drawing has its own test
jest.mock("./components/CircleCanvas", () => ({ CircleCanvas: () => null }));

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

it("loads each gallery tab once with its own order", async () => {
  const urls: string[] = [];
  global.fetch = (async (url: string) => {
    urls.push(url);
    return { ok: true, status: 200, json: async () => ({ data: [], totalPages: 1 }) };
  }) as any;
  const div = document.createElement("div");
  document.body.appendChild(div);
  ReactDOM.render(<App />, div);

  for (const name of ["Gallery", "Trending"]) {
    const tab = Array.from(div.querySelectorAll<HTMLElement>("[role=tab]")).find(t => t.textContent === name);
    tab!.click();
    await wait(700); // longer than the search delay, so a second load would show
  }

  expect(urls.filter(u => u.includes("/api/wallpapers")).map(u => new URL(u).searchParams.get("sort")))
    .toEqual(["recent", "trending"]);
  ReactDOM.unmountComponentAtNode(div);
});
