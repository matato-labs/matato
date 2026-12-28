@behavior @dom @interaction
Feature: Settings

  Scenario: Delivers bot notices after browser permission and worker readiness
    When I enable notifications before the worker is ready
    Then Matato delivers bot notices after browser permission and worker readiness

  Scenario: Reports unavailable bot notices on load when permission exists but registration fails
    When notification registration fails on load
    Then Matato reports unavailable bot notices on load when permission exists but registration fails

  Scenario: Does not display a pending browser notice after the app unmounts
    When a notification arrives after the app closes
    Then Matato does not display a pending browser notice after the app unmounts

  Scenario: Shows a desktop notice only for a valid completion ID
    When the desktop receives valid and invalid completion IDs
    Then Matato shows a desktop notice only for a valid completion ID

  Scenario: Preserves a rejected settings draft across remount, focuses the invalid field, and saves a correction
    When I remount and correct rejected settings
    Then Matato preserves a rejected settings draft across remount, focuses the invalid field, and saves a correction

  Scenario: Opens Voice from Settings and manages the write-only OpenAI key for dictation and Listen
    When I manage the voice key from Settings
    Then Matato opens Voice from Settings and manages the write-only OpenAI key for dictation and Listen
