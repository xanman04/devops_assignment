"""Tests for the explicit, idempotent production live-check fixture command."""
import json
from datetime import timedelta
from io import StringIO
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.management import call_command, CommandError
from django.test import TestCase
from django.utils import timezone

from discovery import services
from discovery.management.commands.prepare_live_check import (
    EVENT_TITLE, GUEST_USERNAME, MARKER, OWNER_USERNAME, RETIRED_NOTE, VENUE_NAME,
)
from discovery.forms import EventForm
from discovery.models import DJProfile, Event, Venue


PASSWORD = "controlled-release-test-password-123456789"


class PrepareLiveCheckTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.category = services.save_category(
            actor=get_user_model().objects.create_superuser("moderator", password="test-password"),
            data={"name": "House", "color": "#123456", "description": "House music"},
        )

    def run_command(self, password=PASSWORD):
        output = StringIO()
        with patch.dict("os.environ", {"LIVE_CHECK_PASSWORD": password}):
            call_command("prepare_live_check", stdout=output)
        return json.loads(output.getvalue())

    def test_rerun_is_stable_and_creates_unprivileged_accounts(self):
        first = self.run_command()
        second = self.run_command()
        self.assertEqual(first["event_id"], second["event_id"])
        self.assertEqual(first["owner_username"], OWNER_USERNAME)
        self.assertEqual(first["guest_username"], GUEST_USERNAME)
        self.assertEqual(first["event_title"], EVENT_TITLE)
        self.assertNotIn("password", first)
        User = get_user_model()
        for username in (OWNER_USERNAME, GUEST_USERNAME):
            user = User.objects.get(username=username)
            self.assertEqual(user.bio, MARKER)
            self.assertFalse(user.is_staff)
            self.assertFalse(user.is_superuser)
            self.assertFalse(user.groups.exists())
            self.assertFalse(user.user_permissions.exists())
            self.assertTrue(user.check_password(PASSWORD))
        self.assertEqual(Venue.objects.filter(name=VENUE_NAME).count(), 1)
        self.assertEqual(Event.objects.filter(title=EVENT_TITLE).count(), 1)

    def test_rejects_unrelated_account_name_without_overwriting_it(self):
        User = get_user_model()
        unrelated = User.objects.create_user(OWNER_USERNAME, password="keep-this-password", bio="not ours")
        with self.assertRaises(CommandError):
            self.run_command()
        unrelated.refresh_from_db()
        self.assertEqual(unrelated.bio, "not ours")
        self.assertTrue(unrelated.check_password("keep-this-password"))
        self.assertFalse(User.objects.filter(username=GUEST_USERNAME).exists())

    def test_rejects_fixture_password_mismatch(self):
        self.run_command()
        with self.assertRaises(CommandError):
            self.run_command("different-controlled-release-password-123456")
        self.assertTrue(get_user_model().objects.get(username=OWNER_USERNAME).check_password(PASSWORD))

    def test_rejects_venue_name_owned_by_another_account(self):
        User = get_user_model()
        unrelated = User.objects.create_user("venue-owner")
        Venue.objects.create(name=VENUE_NAME, address="", latitude=40, longitude=-3,
            timezone="Europe/Madrid", submitted_by=unrelated,
            review_status=Venue.ReviewStatus.APPROVED)
        with self.assertRaises(CommandError):
            self.run_command()
        self.assertFalse(User.objects.filter(username=OWNER_USERNAME).exists())
        self.assertFalse(User.objects.filter(username=GUEST_USERNAME).exists())

    def test_rejects_event_name_owned_by_another_account(self):
        User = get_user_model()
        unrelated = User.objects.create_user("event-owner")
        venue = Venue.objects.create(name="Other venue", address="", latitude=40, longitude=-3,
            timezone="Europe/Madrid", submitted_by=unrelated,
            review_status=Venue.ReviewStatus.APPROVED)
        starts_at = timezone.now() + timedelta(days=7)
        Event.objects.create(creator=unrelated, venue=venue, title=EVENT_TITLE,
            description="Unrelated", starts_at=starts_at, ends_at=starts_at + timedelta(hours=4))
        with self.assertRaises(CommandError):
            self.run_command()
        self.assertFalse(User.objects.filter(username=OWNER_USERNAME).exists())
        self.assertFalse(User.objects.filter(username=GUEST_USERNAME).exists())

    def retire(self):
        output = StringIO()
        call_command("retire_live_check", stdout=output)
        return json.loads(output.getvalue())

    def publicly_listed(self, event_id):
        """Every public Discovery surface that can show the event or venue, and the route Groups uses to accept one."""
        artist = DJProfile.objects.get(name="Fixture artist")
        venue_id = Event.objects.get(pk=event_id).venue_id
        pins = self.client.get("/api/map/events/").json()["venues"]
        surfaces = {
            "browse": self.client.get("/api/browse/").json()["events"],
            "browse by genre": self.client.get(f"/api/browse/?category={self.category.pk}").json()["events"],
            "search": self.client.get("/api/browse/?q=verification").json()["events"],
            "events": self.client.get("/api/events/").json()["events"],
            "map": [event for venue in pins for event in venue["events"]],
            "artist": self.client.get(f"/api/artists/{artist.pk}/").json()["events"],
        }
        listed = {name: any(event["id"] == event_id for event in events) for name, events in surfaces.items()}
        listed["detail"] = self.client.get(f"/api/events/{event_id}/content/").status_code == 200
        listed["groups check"] = self.client.get(f"/api/events/{event_id}/").status_code == 200
        listed["venues"] = any(v["id"] == venue_id for v in self.client.get("/api/venues/").json()["venues"])
        form = EventForm(actor=get_user_model().objects.get(username="moderator"))
        listed["event form"] = form.fields["venue"].queryset.filter(pk=venue_id).exists()
        return listed

    def prepared(self):
        event_id = self.run_command()["event_id"]
        event = Event.objects.get(pk=event_id)
        event.performers.add(DJProfile.objects.get_or_create(name="Fixture artist")[0])
        return event

    def test_event_and_venue_are_public_only_between_prepare_and_retire(self):
        event = self.prepared()
        for _ in range(2):
            self.assertTrue(all(self.publicly_listed(event.pk).values()), self.publicly_listed(event.pk))
            expected = {"hidden_event_ids": [event.pk], "retired_venue_ids": [event.venue_id]}
            self.assertEqual(self.retire(), expected)
            self.assertEqual(self.retire(), expected)
            self.assertFalse(any(self.publicly_listed(event.pk).values()), self.publicly_listed(event.pk))
            self.assertFalse(Venue.objects.filter(review_status=Venue.ReviewStatus.PENDING).exists())
            self.assertEqual(self.run_command()["event_id"], event.pk)
            venue = Venue.objects.get(pk=event.venue_id)
            self.assertEqual((venue.review_status, venue.review_note), (Venue.ReviewStatus.APPROVED, ""))

    def test_prepare_refuses_a_venue_someone_else_reviewed(self):
        event = self.prepared()
        moderator = get_user_model().objects.get(username="moderator")
        for status, note, reviewer in (("rejected", "Not a real venue", moderator), ("rejected", RETIRED_NOTE, moderator),
                                       ("rejected", "", None), ("pending", "", None)):
            Venue.objects.filter(pk=event.venue_id).update(review_status=status, review_note=note, reviewed_by=reviewer)
            with self.assertRaises(CommandError):
                self.run_command()
            self.retire()
            venue = Venue.objects.get(pk=event.venue_id)
            self.assertEqual((venue.review_status, venue.review_note, venue.reviewed_by), (status, note, reviewer))

    def test_retire_leaves_every_other_record_alone(self):
        event = self.prepared()
        owner = get_user_model().objects.get(username=OWNER_USERNAME)
        unrelated = get_user_model().objects.create_user("event-owner")
        times = {"starts_at": event.starts_at, "ends_at": event.ends_at, "description": "Untouched"}
        others = [Venue.objects.create(name=name, address="", latitude=40, longitude=-3, timezone="Europe/Madrid",
                                       submitted_by=user, review_status=Venue.ReviewStatus.APPROVED)
                  for name, user in ((VENUE_NAME, unrelated), (VENUE_NAME + " two", owner))]
        nights = [Event.objects.create(creator=owner, venue=event.venue, title=EVENT_TITLE + " two", **times),
                  Event.objects.create(creator=owner, venue=others[1], title=EVENT_TITLE, **times),
                  Event.objects.create(creator=unrelated, venue=event.venue, title=EVENT_TITLE, **times),
                  Event.objects.create(creator=unrelated, venue=others[0], title=EVENT_TITLE, **times)]
        # A copied title or venue name cannot keep the fixture public either.
        self.assertEqual(self.retire(), {"hidden_event_ids": [event.pk], "retired_venue_ids": [event.venue_id]})
        for venue in others:
            venue.refresh_from_db()
            self.assertEqual(venue.review_status, Venue.ReviewStatus.APPROVED)
        for night in nights:
            night.refresh_from_db()
            self.assertFalse(night.moderation_hidden)

    def test_retire_without_a_fixture_changes_nothing(self):
        self.assertEqual(self.retire(), {"hidden_event_ids": [], "retired_venue_ids": []})

    def test_retire_refuses_an_unrelated_account_with_the_reserved_name(self):
        event = self.prepared()
        get_user_model().objects.filter(username=OWNER_USERNAME).update(bio="not ours")
        with self.assertRaises(CommandError):
            self.retire()
        event.refresh_from_db()
        self.assertFalse(event.moderation_hidden)

    def test_fixture_setup_rolls_back_if_event_creation_fails(self):
        with patch("discovery.management.commands.prepare_live_check.services.save_event",
                   side_effect=RuntimeError("synthetic rollback check")):
            with self.assertRaises(RuntimeError):
                self.run_command()
        self.assertFalse(get_user_model().objects.filter(
            username__in=(OWNER_USERNAME, GUEST_USERNAME)).exists())
        self.assertFalse(Venue.objects.filter(name=VENUE_NAME).exists())
        self.assertFalse(Event.objects.filter(title=EVENT_TITLE).exists())
