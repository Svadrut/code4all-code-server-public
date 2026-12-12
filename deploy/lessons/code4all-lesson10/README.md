# Lesson 10

## Vocabulary

| Word | Meaning |
| --- | --- |
| function | A named, reusable block of code |
| define | Create a function with `def` |
| call | Run a function by writing its name and parentheses |
| parameter | A variable named in a function definition |
| argument | A value supplied when calling a function |
| return | Send a value back to the code that called the function |

## Examples

### 1. Define and call a function

```python
def show_item(name, price):
    print(name, "costs $", price)


show_item("Notebook", 3.50)
show_item("Marker", 1.25)
```

`name` and `price` are parameters. `"Notebook"` and `3.50` are arguments.

### 2. Return a value

```python
def total_with_tax(price):
    return price * 1.07


cost = total_with_tax(10)
print("Total:", cost)
```

Use `return` when the calling code needs to store or use the function's result.

## Individual practice

Make a function that prints a person's name, age, and other traits you choose. Store each person's traits in a dictionary and all the people in a list. Include at least one function that returns a value. Test each function with two different arguments.

Challenge: write a function that takes a list of scores and returns the average.
