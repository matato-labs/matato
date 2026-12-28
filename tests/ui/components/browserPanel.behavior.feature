@behavior @dom @interaction
Feature: Browser panel

  Scenario: Reads metadata without launching and admits only through an empty same-origin POST and first socket message
    When I open an inactive browser panel and then a running one
    Then Matato reads metadata without launching and admits only through an empty same-origin POST and first socket message

  Scenario: Sends input directly to a page filling the sidebar, without a text form
    When I interact with the embedded browser page
    Then Matato sends input directly to a page filling the sidebar, without a text form

  Scenario: Accepts new input after reconnect without replaying old input
    When the browser viewer reconnects after input
    Then Matato accepts new input after reconnect without replaying old input

  Scenario: Shows loading only for the viewed tab, and clears it when that page loads
    When a background tab starts loading
    Then Matato shows loading only for the viewed tab, and clears it when that page loads

  Scenario: Clears pixels synchronously for tab, browser, generation, and session changes and ignores late old frames
    When the browser selection or generation changes
    Then Matato clears pixels synchronously for tab, browser, generation, and session changes and ignores late old frames

  Scenario: Shows a surviving tab when a popup closes during selection
    When a selected popup disappears
    Then Matato shows a surviving tab when a popup closes during selection

  Scenario: Acknowledges identical loaded stills but not old loads and pauses capture while the document is hidden
    When the document is hidden between identical still frames
    Then Matato acknowledges identical loaded stills but not old loads and pauses capture while the document is hidden

  Scenario: Releases canceled gestures and keys with their original physical identity
    When I cancel a gesture and release physical keys
    Then Matato releases canceled gestures and keys with their original physical identity

  Scenario: Routes explicit keyboard, scroll, paste, and JavaScript dialog answers without accepting composition
    When I send keyboard clipboard scroll and dialog input
    Then Matato routes explicit keyboard, scroll, paste, and JavaScript dialog answers without accepting composition

  Scenario: Blocks input with an uncertain browser and presents recovery without retrying actions
    When the browser loses confirmation of an action
    Then Matato blocks input with an uncertain browser and presents recovery without retrying actions
