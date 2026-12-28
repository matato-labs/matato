@behavior @backend
Feature: Timezone

  Scenario: A persisted IANA timezone drives a real future cron event and invalid timezone edits are atomic
    When I schedule a job in a different time zone
    Then a persisted IANA timezone drives a real future cron event and invalid timezone edits are atomic

  Scenario Outline: Reject a fixed offset without saving the accompanying settings edit
    When I change the thinking level and set the workspace timezone to "<offset>"
    Then the timezone is rejected and all workspace settings are unchanged

    Examples:
      | offset |
      | +05:30 |
      | -03:30 |
