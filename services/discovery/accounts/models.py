# Copyright © 2026 Xander Chen. All rights reserved.
from pathlib import Path
import re
from urllib.parse import urlsplit
from uuid import uuid4

from django.contrib.auth.models import AbstractUser
from django.core.exceptions import ValidationError
from django.db import models
from django.utils.deconstruct import deconstructible

from discovery.validators import http_url


class AuthWindow(models.Model):
    """Short-lived HMAC buckets; never stores raw IPs, usernames or passwords."""
    key = models.CharField(primary_key=True, max_length=64)
    minute = models.PositiveBigIntegerField(db_index=True)
    attempts = models.PositiveIntegerField(default=0)


# Demo pictures ship with the static UI. Uploads are named "avatars/<hex>", so they can never match this.
BUNDLED_AVATAR = re.compile(r"bundled/avatars/([a-z0-9_]{1,60}\.webp)")


def avatar_path(instance, filename):
    return f"avatars/{uuid4().hex}{Path(filename).suffix.lower()}"


@deconstructible
class HostValidator:
    """Only accept a link that really points at the named service, so a field cannot hold any other site."""

    def __init__(self, label, *domains):
        self.label, self.domains = label, domains

    def __call__(self, value):
        host = (urlsplit(value).hostname or "").lower()
        if not any(host == domain or host.endswith("." + domain) for domain in self.domains):
            raise ValidationError(f"Use a link to your {self.label} profile.")

    def __eq__(self, other):
        return isinstance(other, HostValidator) and (self.label, self.domains) == (other.label, other.domains)


class User(AbstractUser):
    display_name = models.CharField(max_length=80, blank=True)
    email = models.EmailField(max_length=254, blank=True)
    avatar = models.ImageField(upload_to=avatar_path, blank=True)
    bio = models.CharField(max_length=280, blank=True, help_text="A line or two about you and the music you like.")
    instagram_url = models.URLField(max_length=2048, blank=True, validators=[http_url, HostValidator("Instagram", "instagram.com")])
    spotify_url = models.URLField(max_length=2048, blank=True, validators=[http_url, HostValidator("Spotify", "spotify.com")])
    apple_music_url = models.URLField(max_length=2048, blank=True, validators=[http_url, HostValidator("Apple Music", "music.apple.com")])
    soundcloud_url = models.URLField(max_length=2048, blank=True, validators=[http_url, HostValidator("SoundCloud", "soundcloud.com")])

    SOCIALS = (("instagram", "Instagram"), ("spotify", "Spotify"), ("apple_music", "Apple Music"), ("soundcloud", "SoundCloud"))

    @property
    def public_name(self):
        return self.display_name or self.username

    @property
    def bundled_avatar(self):
        """The picture's path under the UI's assets, or nothing for any name outside the reserved prefix."""
        match = BUNDLED_AVATAR.fullmatch(self.avatar.name or "")
        return f"demo/avatars/{match[1]}" if match else ""

    @property
    def social_links(self):
        """The connected profiles, in a fixed order, as dicts the profile template can loop over."""
        return [{"platform": key, "icon": key.replace("_", "-"), "label": label, "url": getattr(self, f"{key}_url")}
                for key, label in self.SOCIALS if getattr(self, f"{key}_url")]
