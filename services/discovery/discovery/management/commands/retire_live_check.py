"""Take the reserved live-check event and venue out of public view again. Safe to repeat."""
import json

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from discovery.models import Event, Venue
from .prepare_live_check import EVENT_TITLE, MARKER, OWNER_USERNAME, RETIRED_NOTE, VENUE_NAME


class Command(BaseCommand):
    help = "Hide only the fixture account's reserved event and venue between production checks."

    @transaction.atomic
    def handle(self, *args, **options):
        owner = get_user_model().objects.filter(username=OWNER_USERNAME).first()
        if owner and owner.bio != MARKER:
            raise CommandError(f"Refusing records of unrelated account {OWNER_USERNAME}.")
        # Only the fixture account's own records: someone else's venue or event with a reserved name is
        # neither changed nor able to keep the fixture public.
        venues = list(Venue.objects.filter(submitted_by=owner, name=VENUE_NAME).order_by("pk")) if owner else []
        events = list(Event.objects.filter(creator=owner, title=EVENT_TITLE, venue__in=venues).order_by("pk"))
        for event in events:
            if not event.moderation_hidden:
                event.moderation_hidden = True
                event.save(update_fields=["moderation_hidden", "updated_at"])
        for venue in venues:
            # Rejected, not pending: a pending venue would join the moderators' queue after every check.
            # A venue that is already out of public view was reviewed by someone else, so it keeps their review.
            if venue.review_status == Venue.ReviewStatus.APPROVED:
                venue.review_status, venue.review_note = Venue.ReviewStatus.REJECTED, RETIRED_NOTE
                venue.reviewed_by = venue.reviewed_at = None
                venue.save(update_fields=["review_status", "review_note", "reviewed_by", "reviewed_at", "updated_at"])
        self.stdout.write(json.dumps({"hidden_event_ids": [event.pk for event in events],
                                      "retired_venue_ids": [venue.pk for venue in venues]}, separators=(",", ":")))
