@behavior @dom @interaction
Feature: Transcript

  Scenario: Renders safe HTML but removes executable markup and unsafe links
    When I display HTML containing unsafe markup
    Then Matato renders safe HTML but removes executable markup and unsafe links

  Scenario: Keeps HTML inside fenced code as text
    When I display fenced HTML in a reply
    Then Matato keeps HTML inside fenced code as text

  Scenario: Shows local dates after agent Copy and before user Copy
    When I display dated messages beside copy actions
    Then Matato shows local dates after agent Copy and before user Copy

  Scenario: Sends only the selected reply’s prose and file paths for speech and copies the original Markdown
    When I listen to and copy a formatted reply
    Then Matato sends only the selected reply’s prose and file paths for speech and copies the original Markdown

  Scenario: Stops previous speech and discards late audio after switching replies or leaving the session
    When I switch replies and leave during playback
    Then Matato stops previous speech and discards late audio after switching replies or leaving the session

  Scenario: Stops speech when the conversation is covered and ignores late audio
    When a conversation is covered during playback
    Then Matato stops speech when the conversation is covered and ignores late audio

  Scenario: Plays the opening sentence first and prepares only the next segment during playback
    When I listen to a multi-sentence answer
    Then Matato plays the opening sentence first and prepares only the next segment during playback

  Scenario: Plays an oversized Unicode word without exceeding the speech byte limit or dropping text
    When I listen to a long Unicode word
    Then Matato plays an oversized Unicode word without exceeding the speech byte limit or dropping text

  Scenario: Reports a failed prefetch only after the current segment ends
    When prefetch fails during playback
    Then Matato reports a failed prefetch only after the current segment ends

  Scenario: Cancels the prefetch as soon as the current audio fails
    When the playing segment fails
    Then Matato cancels the prefetch as soon as the current audio fails

  Scenario: Adds accessible working text to the existing transcript log until the turn ends
    When a transcript starts and finishes a turn
    Then Matato adds accessible working text to the existing transcript log until the turn ends

  Scenario: Shows the working avatar with a reduced-motion fallback and no animation toggle
    When I view the working avatar with reduced motion
    Then Matato shows the working avatar with a reduced-motion fallback and no animation toggle

  Scenario: Retry older messages
    When I retry loading older messages after a failure
    Then the transcript announces loading and prevents duplicate retries

  Scenario: Every working avatar repeats throughout long turns
    Then all working avatars are configured to loop indefinitely
