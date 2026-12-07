"""Expose one local raster generator to a headless Claude Code session."""

import argparse
from pathlib import Path

from image_agent_runner import MAX_PROMPT_LENGTH, REFERENCE_FILENAMES, ImageAgentError
from image_agent_runner import generate_image as render_image
from mcp.server.fastmcp import FastMCP


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("renderer", choices=("codex", "antigravity"))
    parser.add_argument("workspace", type=Path)
    parser.add_argument("timeout_seconds", type=int)
    parser.add_argument("--use-reference", action="count", default=0)
    args = parser.parse_args()
    if args.use_reference > len(REFERENCE_FILENAMES):
        parser.error("Too many reference images.")
    references = tuple(args.workspace / name for name in REFERENCE_FILENAMES[:args.use_reference])
    mcp = FastMCP("SpriteBook")
    attempted = False

    @mcp.tool()
    def generate_image(prompt: str) -> str:
        """Generate one raster image from a description and save it for SpriteBook."""
        nonlocal attempted
        prompt = prompt.strip()
        if not 1 <= len(prompt) <= MAX_PROMPT_LENGTH:
            return f"Provide an image description of 1 to {MAX_PROMPT_LENGTH} characters."
        if attempted:
            return "This request already used its image generation attempt."
        # Keep automatic tool retries from spending quota on additional images.
        attempted = True
        try:
            render_image(
                args.renderer,
                prompt,
                args.workspace,
                args.timeout_seconds,
                nested=True,
                reference_images=references,
            )
        except ImageAgentError as exc:
            return str(exc)
        return "Saved the generated image to image.png."

    mcp.run(transport="stdio")


if __name__ == "__main__":
    main()
