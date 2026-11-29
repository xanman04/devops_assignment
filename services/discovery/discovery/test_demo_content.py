"""The operator command that loads the fictional Assignment 1 demo content."""
import json
import os
from datetime import timedelta
from io import StringIO
from pathlib import Path
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import TestCase
from django.utils import timezone

from discovery.models import Event, EventCard, EventChange, EventFollow, Venue
from discovery.services import public_events

PASSWORD = 'Distant-comet-demo-471'


class DemoContentTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        call_command('seed_discovery', stdout=StringIO())

    def load(self, *arguments, password=PASSWORD):
        output = StringIO()
        with patch.dict(os.environ, {'DEMO_ACCOUNT_PASSWORD': password}):
            call_command('seed_demo_content', *arguments, stdout=output)
        return output.getvalue()

    def test_loads_upcoming_public_events_once_without_printing_the_password(self):
        output = self.load()
        result = json.loads(output.strip().splitlines()[-1])
        self.assertEqual((result['events'], result['events_created'], len(result['accounts'])), (25, 25, 12))
        self.assertNotIn(PASSWORD, output)
        now = timezone.now()
        events = Event.objects.all()
        self.assertTrue(all(now < e.starts_at < now + timedelta(days=66) for e in events))
        self.assertEqual(public_events().count(), 25)
        self.assertTrue(all(e.demo_poster and e.description for e in events))
        visible = [e.description for e in events] + [text for v in Venue.objects.all() for text in (v.name, v.address)]
        self.assertFalse([text for text in visible if 'demo' in text.lower() or 'fictional' in text.lower()])
        rick = get_user_model().objects.get(username='rick_sanchez')
        self.assertTrue(rick.check_password(PASSWORD))
        self.assertFalse(rick.is_staff or rick.is_superuser)
        self.assertEqual(EventCard.objects.filter(user=rick).count(), 18)
        self.assertTrue(Venue.objects.filter(review_status='pending').exists())
        counts = (Event.objects.count(), Venue.objects.count(), EventCard.objects.count(), EventFollow.objects.count())
        again = json.loads(self.load().strip().splitlines()[-1])
        self.assertEqual((again['events_created'], again['events_moved']), (0, 0))
        self.assertEqual(counts, (Event.objects.count(), Venue.objects.count(), EventCard.objects.count(),
                                  EventFollow.objects.count()))

    def test_removes_earlier_demo_wording_and_nothing_else(self):
        self.load()
        organizer = get_user_model().objects.get(username='demo_organizer')
        old, edited, shouted = Event.objects.order_by('pk')[:3]
        plain, note = old.description, '\n\nFictional demo listing.'
        kept = {edited.pk: edited.description + note + ' Doors at nine.', shouted.pk: shouted.description + note.upper()}
        Event.objects.filter(pk=old.pk).update(description=plain + note)
        for pk, description in kept.items():
            Event.objects.filter(pk=pk).update(description=description)
        address = 'Fictional demo venue — not a real address or destination.'
        venue = Venue.objects.get(name='Canal Room')
        Venue.objects.filter(pk=venue.pk).update(name='Demo: Canal Room', address=address)
        theirs = Venue.objects.create(name='Demo: Canal Room', address=address, latitude='1', longitude='1', timezone='Europe/Paris',
                                      submitted_by=get_user_model().objects.create_user('someone', password=PASSWORD))
        relocated = Venue.objects.get(name='Northside Hall')
        Venue.objects.filter(pk=relocated.pk).update(name='Demo: Northside Hall', address='A street the owner typed')
        changes, venues = EventChange.objects.count(), Venue.objects.count()
        for _ in range(2):
            self.load()
            self.assertEqual(Event.objects.get(pk=old.pk).description, plain)
            self.assertEqual({pk: Event.objects.get(pk=pk).description for pk in kept}, kept)
            venue.refresh_from_db()
            self.assertEqual((venue.name, venue.address), ('Canal Room', ''))
            theirs.refresh_from_db()
            relocated.refresh_from_db()
            self.assertEqual((theirs.name, theirs.address), ('Demo: Canal Room', address))
            self.assertEqual(relocated.name, 'Demo: Northside Hall')
            self.assertEqual(EventChange.objects.count(), changes)
            self.assertEqual(Venue.objects.count(), venues + 1)  # the relocated one no longer matches, so its record is added again
        self.assertEqual(Venue.objects.filter(submitted_by=organizer, name='Canal Room').count(), 1)

    def test_bundled_pictures_are_set_once_and_every_file_ships_with_the_ui(self):
        self.load()
        users = get_user_model().objects
        pictures = {u.username: u.bundled_avatar for u in users.exclude(avatar='')}
        self.assertEqual(pictures['rick_sanchez'], 'demo/avatars/rick_sanchez.webp')
        self.assertEqual(pictures['morty_smith'], 'demo/avatars/morty_smith.webp')
        self.assertNotIn('demo_sam', pictures)
        # The service image does not carry the UI, so this part runs where the repository is checked out (CI's service job).
        assets = next((p / 'ui' / 'assets' for p in Path(__file__).resolve().parents if (p / 'ui' / 'assets').is_dir()), None)
        for path in pictures.values():
            if assets is not None:
                self.assertTrue((assets / path).is_file(), path)
        # Accounts loaded before pictures existed get theirs; a different one is left alone.
        users.filter(username='rick_sanchez').update(avatar='')
        users.filter(username='jerry_smith').update(avatar='avatars/own.jpg')
        self.load()
        self.assertEqual(users.get(username='rick_sanchez').bundled_avatar, 'demo/avatars/rick_sanchez.webp')
        self.assertEqual(users.get(username='jerry_smith').avatar.name, 'avatars/own.jpg')

    def test_dates_move_forward_only_when_asked(self):
        self.load()
        event = Event.objects.get(title='Blue Hour Circuit')
        planned = event.starts_at
        Event.objects.filter(pk=event.pk).update(starts_at=planned - timedelta(days=90),
                                                 ends_at=event.ends_at - timedelta(days=90))
        self.load()
        self.assertLess(Event.objects.get(pk=event.pk).starts_at, timezone.now())
        moved = json.loads(self.load('--refresh-dates').strip().splitlines()[-1])
        self.assertEqual(moved['events_moved'], 1)
        self.assertEqual(Event.objects.get(pk=event.pk).starts_at, planned)

    def test_refuses_weak_wrong_or_foreign_accounts_and_changes_nothing(self):
        with self.assertRaisesMessage(CommandError, 'at least 12'):
            self.load(password='short')
        with self.assertRaisesMessage(CommandError, 'was rejected'):
            self.load(password='123456789012')
        get_user_model().objects.create_user('rick_sanchez', password='someone-elses-account')
        with self.assertRaisesMessage(CommandError, 'Refusing to adopt'):
            self.load()
        self.assertEqual(get_user_model().objects.count(), 1)
        self.assertFalse(Event.objects.exists())
        get_user_model().objects.all().delete()
        self.load()
        with self.assertRaisesMessage(CommandError, 'does not match'):
            self.load(password='Another-comet-demo-912')
