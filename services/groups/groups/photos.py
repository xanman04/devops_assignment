# Copyright © 2026 Xander Chen. All rights reserved.
"""Group-photo preparation kept as a stable entry point for the group service."""
from config.images import prepare_image

# Demo pictures shipped with the static UI (under ui/assets). Uploads are named "groups/<random>", so they never match.
BUNDLED_PHOTOS = frozenset({"demo/groups/smith-family.webp", "demo/groups/solo-attenders.webp"})


def bundled_photo(group):
    """The picture's path in the UI's assets, or "" when the group has none. Never an uploaded file's path."""
    return group.photo.name if group.photo.name in BUNDLED_PHOTOS else ""


def prepare_photo(upload):
    return prepare_image(upload, kind="photo")
