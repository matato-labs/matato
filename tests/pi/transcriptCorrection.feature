@transcriptCorrection
Feature: Live transcript correction
  Scenario: Only a completed Terra answer can replace the recognized speech
    Given the recognized speech is "Can you проверить the build?"
    When Terra starts a correction with "Can you check"
    Then the correction is still pending
    When Terra completes the correction with "  Can you check the build?  "
    Then the corrected transcript is "Can you check the build?"

  Scenario Outline: An unusable correction must not change the speaker's words
    Given the recognized speech is "Do not deploy version 3."
    When the correction provider returns <reply>
    Then the original speech is retained

    Examples:
      | reply                         |
      | a truncated answer            |
      | an answer from another model  |
      | two conflicting answers       |
      | a blank transcript            |
      | an oversized transcript       |
      | malformed JSON                |
      | a missing transcript          |
      | a non-text transcript         |

  Scenario Outline: Only nonblank live speech goes to the correction provider
    Given the recognized speech is "<speech>"
    When the recording is transcribed for <mode>
    Then the correction request count is <requests>
    And the returned speech is "<result>"

    Examples:
      | mode      | speech        | requests | result         |
      | live voice | The tests is  | 1        | The tests are  |
      | live voice |               | 0        |                |
      | dictation | The tests is  | 0        | The tests is   |
