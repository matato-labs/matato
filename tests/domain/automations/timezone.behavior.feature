@behavior @backend
Feature: Timezone

  Scenario: A persisted IANA timezone drives a real future cron event and invalid timezone edits are atomic
    When I schedule a job in a different time zone
    Then a persisted IANA timezone drives a real future cron event and invalid timezone edits are atomic
