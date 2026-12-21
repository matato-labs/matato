@dictationRuntime
Feature: Dictation harness selection

  Scenario: Each dictation uses the current harness without restarting Matato
    Given a single Matato runtime with simulated speech recognition
    When I dictate after selecting "pi" in settings
    Then correction requests only "pi"
    When I dictate after selecting "codex" in settings
    Then correction requests only "codex"
    When I dictate after selecting "pi" in settings
    Then correction requests only "pi"
