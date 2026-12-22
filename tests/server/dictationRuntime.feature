@dictationRuntime
Feature: Dictation harness selection

  Scenario Outline: Only an explicit opt-in enables proofreading
    Given the dictation rewrite flag is "<value>"
    And a single Matato runtime with simulated speech recognition
    When I dictate after selecting "<harness>" in settings
    Then dictation returns the original draft without starting a harness

    Examples:
      | value | harness |
      | unset | pi      |
      | 0     | codex   |
      | true  | pi      |
      | 01    | codex   |

  Scenario: Each dictation uses the current harness without restarting Matato
    Given the dictation rewrite flag is "1"
    And a single Matato runtime with simulated speech recognition
    When I dictate after selecting "pi" in settings
    Then correction requests only "pi"
    When I dictate after selecting "codex" in settings
    Then correction requests only "codex"
    When I dictate after selecting "pi" in settings
    Then correction requests only "pi"
